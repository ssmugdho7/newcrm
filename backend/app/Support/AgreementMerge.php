<?php

namespace App\Support;

use App\Models\Agreement;
use App\Models\CompanyProfile;
use App\Models\CustomerAccount;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\User;
use App\Services\Appearance\AppearanceService;
use App\Support\Solar\SolarContracts;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Merge fields in contract and proposal text, such as {client_company} or {contract_datestart}.
 * The names follow the legacy CRM, so imported templates keep working. Fields are filled in when
 * the agreement is sent; the initials fields are filled in with the signer's initials on acceptance.
 */
final class AgreementMerge
{
    /** Filled in when the customer signs, not when it is sent. */
    public const INITIALS = ['customer_initials', 'contacts_initials', 'contact_initials', 'initials', 'c_initials', 'c_initial'];

    /** Upper and lower case don't matter in a field's name, as in the legacy CRM. */
    private const FIELD = '/\{([a-z0-9_]{1,80})\}/i';

    /** @var array<string, string> field => label, for the picker */
    private const BASE = [
        'client_company' => 'Customer: company or account name',
        'contact_fullname' => 'Customer: contact full name',
        'contact_firstname' => 'Customer: contact first name',
        'contact_lastname' => 'Customer: contact last name',
        'contact_email' => 'Customer: contact email',
        'client_phonenumber' => 'Customer: phone',
        'client_address' => 'Customer: street address',
        'client_city' => 'Customer: city',
        'client_state' => 'Customer: state',
        'client_zip' => 'Customer: ZIP code',
        'client_full_address' => 'Customer: full billing address',
        'client_service_address' => 'Customer: service (project) address',
        'contract_number' => 'Agreement: number',
        'contract_subject' => 'Agreement: title',
        'contract_contract_value' => 'Agreement: value',
        'contract_datestart' => 'Contract: start date',
        'contract_dateend' => 'Contract: end date',
        'contract_type' => 'Contract: type',
        'contract_description' => 'Contract: description',
        'contract_link' => 'Agreement: link to read and sign',
        'project_name' => 'Agreement: project name',
        'proposal_items' => 'Proposal: table of items and totals',
        'proposal_total' => 'Proposal: total',
        'proposal_subtotal' => 'Proposal: subtotal',
        'proposal_date' => 'Proposal: date',
        'proposal_open_till' => 'Proposal: open until',
        'proposal_assigned' => 'Proposal: assigned to',
        'proposal_proposal_to' => 'Proposal: written to',
        'proposal_email' => 'Proposal: email',
        'proposal_phone' => 'Proposal: phone',
        'proposal_address' => 'Proposal: street address',
        'proposal_city' => 'Proposal: city',
        'proposal_state' => 'Proposal: state',
        'proposal_zip' => 'Proposal: ZIP code',
        'companyname' => 'Our company name',
        'date' => 'Today’s date',
        'customer_initials' => 'Signer’s initials (filled in when they sign)',
    ];

    /** Other names the legacy CRM used for the same values. */
    private const ALIASES = [
        'contract_id' => 'contract_number', 'company_name' => 'companyname', 'contracts_customer_email' => 'contact_email',
        'contract_created_at' => 'date', 'contact_phonenumber' => 'client_phonenumber', 'proposal_number' => 'contract_number', 'proposal_subject' => 'contract_subject',
        'proposal_id' => 'contract_number', 'proposal_created_at' => 'proposal_date', 'proposal_short_url' => 'contract_link', 'proposal_public_link' => 'contract_link',
        'contract_short_url' => 'contract_link', 'proposal_link' => 'contract_link', 'proposal_project' => 'project_name', 'contract_project' => 'project_name',
    ];

    /**
     * Names the legacy templates use for a contract's own fields, though the field is called something else there.
     * They only count while there is a field with the name on the right.
     */
    private const FIELD_ALIASES = [
        'contracts_terms' => 'contract_contracts_terms', 'contracts_payment_method' => 'contract_payment_method', 'contracts_remaining' => 'contract_contract_balance',
        'contracts_after_install_payment' => 'contract_total_due_after_inspection', 'customers_project_address' => 'contract_project_address', 'project_address' => 'contract_project_address',
        'scope_of_work' => 'contract_scope_of_work',
    ];

    /** Fields the legacy CRM filled in that have no counterpart here: the logo heads every contract by itself. They stay empty. */
    private const BLANKS = ['client_country', 'proposal_country', 'logo_image_with_url', 'terms_and_conditions_url'];

    /**
     * Every field staff can insert, with a label: the built-in ones, then the agreement's and the
     * customer's custom fields (not sensitive or hidden ones, such as card numbers).
     *
     * @return list<array{key: string, label: string}>
     */
    public static function catalog(string $kind): array
    {
        $fields = [];
        foreach (self::BASE as $key => $label) {
            if (($kind === 'contract' && str_starts_with($key, 'proposal_')) || ($kind === 'proposal' && in_array($key, ['contract_datestart', 'contract_dateend', 'contract_type'], true))) {
                continue;
            }
            $fields[] = ['key' => $key, 'label' => $label];
        }
        foreach ([$kind => ucfirst($kind), 'customer' => 'Customer'] as $type => $prefix) {
            foreach (self::customFields($type) as $key => $field) {
                $fields[] = ['key' => $key, 'label' => $prefix.' field: '.$field->name];
            }
        }
        // Filled in only when a contract is made from a solar analysis.
        if ($kind === 'contract') {
            foreach (SolarContracts::FIELDS as $key => $label) {
                $fields[] = ['key' => $key, 'label' => $label];
            }
        }

        return $fields;
    }

    /** The placeholder for a custom field, such as {contract_down_payment} for "Down Payment" on contracts. */
    public static function customKey(string $type, string $name): string
    {
        return $type.'_'.(Str::slug($name, '_') ?: 'field');
    }

    /** Longest text, and longest formatted HTML (which carries markup and may hold small inline images). */
    public const TEXT_MAX = 60000;

    public const HTML_MAX = 250000;

    /**
     * Stored content for a contract, proposal or template: plain text with Unix line breaks, or
     * formatted HTML cleaned by SafeHtml::document. Throws a validation error when nothing is left.
     *
     * @return array{content: string, content_format: string}
     */
    public static function content(string $content, string $format): array
    {
        if ($format === 'html') {
            $clean = SafeHtml::document($content);
            if (trim(SafeHtml::text($clean)) === '' && ! str_contains($clean, '<img') && ! str_contains($clean, '<iframe')) {
                throw ValidationException::withMessages(['content' => 'Write the text first.']);
            }
            if (strlen($clean) > self::HTML_MAX) {
                throw ValidationException::withMessages(['content' => 'The formatted text is too long. Use smaller images, or link to them.']);
            }

            return ['content' => $clean, 'content_format' => 'html'];
        }
        $text = str_replace("\r\n", "\n", $content);
        if (mb_strlen($text) > self::TEXT_MAX) {
            throw ValidationException::withMessages(['content' => 'The text can be at most 60,000 characters.']);
        }

        return ['content' => $text, 'content_format' => 'text'];
    }

    /** Validation for the content fields of a contract, proposal or template. */
    public static function rules(): array
    {
        return [
            'content' => ['required', 'string', 'max:'.(self::HTML_MAX * 2)],
            'content_format' => ['nullable', 'string', 'in:text,html'],
        ];
    }

    /** Replaces every known field except the initials. Unknown fields are left as typed. In HTML the values are escaped. */
    public static function fill(Agreement $agreement): string
    {
        $values = self::values($agreement);
        $content = (string) $agreement->content;
        if ($agreement->content_format === 'html') {
            $values = ['proposal_items' => LineItems::html($agreement)] + array_map(fn (string $value): string => str_replace("\n", '<br>', e($value)), $values);
            // A table can't sit inside a paragraph, so the field's own paragraph makes way for it.
            $content = (string) preg_replace('#<p(?:\s[^>]*)?>(?:\s|&nbsp;|<br\s*/?>)*(\{proposal_items\})(?:\s|&nbsp;|<br\s*/?>)*</p>#i', '$1', $content);
        }

        return (string) preg_replace_callback(self::FIELD, function (array $match) use ($values): string {
            $key = self::resolve($match[1], $values);

            return $key !== null ? $values[$key] : $match[0];
        }, $content);
    }

    /** The field a name in the text stands for, or null when there is none. @param array<string, string> $values */
    private static function resolve(string $name, array $values): ?string
    {
        $name = strtolower($name);
        $key = self::ALIASES[$name] ?? $name;
        if (! array_key_exists($key, $values)) {
            $key = self::FIELD_ALIASES[$name] ?? (str_starts_with($name, 'contracts_') ? 'contract_'.substr($name, 10) : $key);
        }

        return array_key_exists($key, $values) ? $key : null;
    }

    /**
     * What every name that can stand in the text says right now, for the editor: it shows the values while the
     * contract is written. The agreement may not be saved yet, so its own fields can come from the form.
     *
     * @param  array<int|string, mixed>  $typed  field id => what the form holds
     * @return array<string, array{label: string, value: string, field: int|null, on: string|null}>
     */
    public static function live(Agreement $agreement, array $typed = []): array
    {
        $values = self::values($agreement, $typed);
        if (! empty($agreement->items)) {
            // The editor shows values inside a line of text; the table itself is in the preview.
            $values['proposal_items'] = count($agreement->items) === 1 ? '1 item, '.$values['proposal_total'] : count($agreement->items).' items, '.$values['proposal_total'];
        }
        $labels = array_column(self::catalog($agreement->kind), 'label', 'key');
        $custom = [];
        foreach (['customer', $agreement->kind] as $type) {
            foreach (self::customFields($type) as $key => $field) {
                $custom[$key] = ['field' => $field->id, 'on' => $type];
            }
        }
        $live = [];
        foreach ([...array_keys($values), ...array_keys(self::ALIASES), ...array_keys(self::FIELD_ALIASES)] as $name) {
            $key = self::resolve($name, $values);
            if ($key !== null) {
                $live[$name] = ['label' => $labels[$key] ?? $name, 'value' => $values[$key]] + ($custom[$key] ?? ['field' => null, 'on' => str_starts_with($key, 'client_') || str_starts_with($key, 'contact_') ? 'customer' : null]);
            }
        }

        return $live;
    }

    /** Names in curly brackets that mean nothing here. The customer would read them as they are. @return list<string> */
    public static function unknown(Agreement $agreement): array
    {
        preg_match_all(self::FIELD, $agreement->sourceContent(), $matches);
        $values = self::values($agreement);

        return array_values(array_unique(array_filter($matches[1], fn (string $name): bool => self::resolve($name, $values) === null && ! in_array(strtolower($name), self::INITIALS, true))));
    }

    /**
     * The known fields in an agreement's text, in the order they appear: what each will say, and the custom
     * field to fill in when that is where its value comes from.
     *
     * @return list<array{key: string, label: string, value: string, field: array{id: int, name: string, type: string, options: list<string>}|null, on: string|null}>
     */
    public static function used(Agreement $agreement): array
    {
        preg_match_all(self::FIELD, $agreement->sourceContent(), $matches);
        $values = self::values($agreement);
        $labels = array_column(self::catalog($agreement->kind), 'label', 'key');
        $custom = [];
        foreach ([$agreement->kind, 'customer'] as $type) {
            foreach (self::customFields($type) as $key => $field) {
                $custom[$key] = ['on' => $type, 'field' => ['id' => $field->id, 'name' => $field->name, 'type' => $field->type, 'options' => $field->options ?? []]];
            }
        }
        $fields = [];
        foreach (array_unique($matches[1]) as $name) {
            $key = self::resolve($name, $values);
            if ($key !== null && ! in_array($key, self::BLANKS, true)) {
                $fields[$key] = ['key' => $name, 'label' => $labels[$key] ?? $name, 'value' => $values[$key], 'field' => $custom[$key]['field'] ?? null, 'on' => $custom[$key]['on'] ?? null];
            }
        }

        return array_values($fields);
    }

    /** Puts the signer's initials where the initials boxes are: as drawn in a formatted text, otherwise as letters. */
    public static function initials(string $content, string $signer, ?string $letters = null, ?string $drawn = null): string
    {
        $letters = trim((string) $letters) !== '' ? trim((string) $letters) : self::lettersOf($signer);
        $text = $letters !== '' ? e($letters) : '—';
        $initials = $drawn !== null ? '<img src="'.e($drawn).'" alt="'.$text.'" style="height: 28px">' : $text;

        return (string) preg_replace_callback(self::initialsPattern(), fn (): string => $initials, $content);
    }

    /** "Jamie Morgan" gives "JM". */
    private static function lettersOf(string $signer): string
    {
        return collect(preg_split('/\s+/u', trim($signer)) ?: [])->filter()->map(fn (string $part) => mb_strtoupper(mb_substr($part, 0, 1)))->implode('');
    }

    /** Whether the signer has to put initials in the text. */
    public static function asksInitials(string $content): bool
    {
        return preg_match(self::initialsPattern(), $content) === 1;
    }

    private static function initialsPattern(): string
    {
        return '/\{(?:'.implode('|', self::INITIALS).')\}/i';
    }

    /** A blank to initial, for copies read or printed before anyone signed. */
    public static function initialBlanks(string $content): string
    {
        return (string) preg_replace(self::initialsPattern(), '______', $content);
    }

    /**
     * @param  array<int|string, mixed>  $typed  the agreement's own fields as the form holds them, before they are saved
     * @return array<string, string>
     */
    private static function values(Agreement $agreement, array $typed = []): array
    {
        $account = $agreement->customer_account_id ? CustomerAccount::query()->find($agreement->customer_account_id) : null;
        $contact = $account ? User::query()->where('customer_account_id', $account->id)->orderBy('id')->first(['name', 'email', 'contact_phone']) : null;
        $lead = $account === null ? $agreement->lead : null;
        $person = trim((string) ($contact->name ?? $lead?->name ?? ''));
        [$first, $last] = array_pad(preg_split('/\s+/u', $person, 2) ?: [], 2, '');
        [$street, $city, $state, $zip] = self::address($account?->billing_address);
        if ($lead !== null) {
            [$street, $city, $state, $zip] = [(string) $lead->address, (string) $lead->city, (string) $lead->state, (string) $lead->zip];
        }
        $day = fn ($date): string => $date ? $date->format('m/d/Y') : '';
        $to = self::recipient($agreement);
        [$street2, $city2, $state2, $zip2] = filled($agreement->to_address) ? self::address($agreement->to_address) : [$street, $city, $state, $zip];
        $values = [
            'client_company' => (string) ($account->name ?? ($lead?->company ?: $lead?->name) ?? ''),
            'contact_fullname' => $person,
            'contact_firstname' => $first,
            'contact_lastname' => $last,
            'contact_email' => (string) ($contact->email ?? $lead?->email ?? ''),
            'client_phonenumber' => (string) ($account->phone ?? $contact->contact_phone ?? $lead?->phone ?? ''),
            'client_address' => $street,
            'client_city' => $city,
            'client_state' => $state,
            'client_zip' => $zip,
            'client_full_address' => trim((string) ($account->billing_address ?? implode(', ', array_filter([$street, $city, trim($state.' '.$zip)])))),
            'client_service_address' => trim((string) ($account->service_address ?? '')),
            'contract_number' => $agreement->exists ? $agreement->number() : '',
            'contract_subject' => (string) $agreement->title,
            'contract_contract_value' => '$'.number_format($agreement->value_cents / 100, 2),
            'contract_datestart' => $day($agreement->starts_on),
            'contract_dateend' => $day($agreement->ends_on),
            'proposal_items' => LineItems::text($agreement),
            'proposal_total' => LineItems::money((int) $agreement->value_cents),
            'proposal_subtotal' => LineItems::money((int) (empty($agreement->items) ? $agreement->value_cents : $agreement->subtotal_cents)),
            'proposal_date' => $day($agreement->proposal_date ?? $agreement->created_at?->setTimezone('America/New_York')),
            'proposal_open_till' => $day($agreement->valid_until),
            'proposal_assigned' => (string) $agreement->assignee?->name,
            'proposal_proposal_to' => $to['name'],
            'proposal_email' => $to['email'],
            'proposal_phone' => $to['phone'],
            'proposal_address' => $street2,
            'proposal_city' => $city2,
            'proposal_state' => $state2,
            'proposal_zip' => $zip2,
            'contract_type' => (string) $agreement->contractType?->name,
            'contract_description' => trim(str_replace("\r\n", "\n", (string) $agreement->description)),
            'contract_link' => $agreement->exists ? rtrim((string) config('crm.frontend_url'), '/').$agreement->publicPath() : '',
            'project_name' => (string) $agreement->project?->name,
            ...array_fill_keys(self::BLANKS, ''),
            'companyname' => self::companyName(),
            'date' => now('America/New_York')->format('m/d/Y'),
        ];
        foreach ([$agreement->kind => $agreement->id, 'customer' => $account?->id] as $type => $id) {
            $fields = self::customFields($type);
            $stored = $id && $fields ? CustomFieldValue::query()->where('record_id', $id)->whereIn('custom_field_id', array_map(fn ($field) => $field->id, $fields))->get()->keyBy('custom_field_id') : collect();
            foreach ($fields as $key => $field) {
                try {
                    $value = (string) ($stored->get($field->id)?->value ?? '');
                } catch (Throwable) {
                    $value = '';
                }
                if ($type === $agreement->kind && array_key_exists($field->id, $typed)) {
                    $given = $typed[$field->id];
                    $value = is_array($given) ? implode("\n", array_filter($given, is_string(...))) : (is_scalar($given) ? (string) $given : '');
                }
                $value = trim(str_replace("\r\n", "\n", $value));
                $values[$key] = $field->type === 'textarea' ? $value : str_replace("\n", ', ', $value);
            }
        }

        return $values;
    }

    /**
     * Who a proposal is written to: what its form says, otherwise the customer's or the lead's own details.
     *
     * @return array{name: string, email: string, phone: string, address: string}
     */
    public static function recipient(Agreement $agreement): array
    {
        $own = ['name' => '', 'email' => '', 'phone' => '', 'address' => ''];
        if ($agreement->customer_account_id && ($account = CustomerAccount::query()->find($agreement->customer_account_id))) {
            $contact = User::query()->where('customer_account_id', $account->id)->orderBy('id')->first(['name', 'email', 'contact_phone']);
            $own = ['name' => (string) $account->name, 'email' => (string) $contact?->email, 'phone' => (string) ($account->phone ?? $contact?->contact_phone), 'address' => trim((string) $account->billing_address)];
        } elseif ($agreement->lead) {
            $lead = $agreement->lead;
            $own = ['name' => (string) $lead->name, 'email' => (string) $lead->email, 'phone' => (string) $lead->phone,
                'address' => trim($lead->address."\n".implode(', ', array_filter([$lead->city, trim($lead->state.' '.$lead->zip)])))];
        }

        return ['name' => $agreement->to_name ?: $own['name'], 'email' => $agreement->to_email ?: $own['email'], 'phone' => $agreement->to_phone ?: $own['phone'], 'address' => $agreement->to_address ?: $own['address']];
    }

    /** Splits "street\nCity, ST 12345" into its parts. Anything else stays in the street. */
    private static function address(?string $address): array
    {
        $lines = array_values(array_filter(array_map('trim', explode("\n", str_replace("\r\n", "\n", (string) $address)))));
        if ($lines === []) {
            return ['', '', '', ''];
        }
        if (count($lines) > 1 && preg_match('/^(.+?),\s*(.+?)\s+(\d{5}(?:-\d{4})?)$/u', end($lines), $match)) {
            array_pop($lines);

            return [implode(', ', $lines), $match[1], $match[2], $match[3]];
        }

        return [implode(', ', $lines), '', '', ''];
    }

    /** @return array<string, CustomField> placeholder => field */
    private static function customFields(string $type): array
    {
        $fields = [];
        foreach (CustomField::query()->where('record_type', $type)->where('sensitive', false)->where('hidden', false)->orderBy('position')->orderBy('id')->get() as $field) {
            $fields[self::customKey($type, $field->name)] ??= $field;
        }

        return $fields;
    }

    private static function companyName(): string
    {
        $name = CompanyProfile::current()->name;
        if (filled($name)) {
            return (string) $name;
        }
        try {
            return (string) (app(AppearanceService::class)->published()['brand_name'] ?? 'Smart Choice');
        } catch (Throwable) {
            return 'Smart Choice';
        }
    }
}
