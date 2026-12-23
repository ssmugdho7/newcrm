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
    public const INITIALS = ['customer_initials', 'contacts_initials', 'contact_initials', 'initials'];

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
        'proposal_open_till' => 'Proposal: open until',
        'companyname' => 'Our company name',
        'date' => 'Today’s date',
        'customer_initials' => 'Signer’s initials (filled in when they sign)',
    ];

    /** Other names the legacy CRM used for the same values. */
    private const ALIASES = [
        'contract_id' => 'contract_number', 'company_name' => 'companyname', 'contracts_customer_email' => 'contact_email',
        'contract_created_at' => 'date', 'contact_phonenumber' => 'client_phonenumber', 'proposal_number' => 'contract_number', 'proposal_subject' => 'contract_subject',
    ];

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
            if (($kind === 'contract' && $key === 'proposal_open_till') || ($kind === 'proposal' && in_array($key, ['contract_datestart', 'contract_dateend'], true))) {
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
            if (trim(SafeHtml::text($clean)) === '' && ! str_contains($clean, '<img')) {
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
        if ($agreement->content_format === 'html') {
            $values = array_map(fn (string $value): string => e($value), $values);
        }

        return (string) preg_replace_callback('/\{([a-z0-9_]{1,80})\}/', function (array $match) use ($values): string {
            $key = self::ALIASES[$match[1]] ?? $match[1];

            return array_key_exists($key, $values) ? $values[$key] : $match[0];
        }, (string) $agreement->content);
    }

    /**
     * The known fields in an agreement's text, in the order they appear: what each will say, and the custom
     * field to fill in when that is where its value comes from.
     *
     * @return list<array{key: string, label: string, value: string, field_id: int|null, on: string|null}>
     */
    public static function used(Agreement $agreement): array
    {
        preg_match_all('/\{([a-z0-9_]{1,80})\}/', $agreement->sourceContent(), $matches);
        $values = self::values($agreement);
        $labels = array_column(self::catalog($agreement->kind), 'label', 'key');
        $custom = [];
        foreach ([$agreement->kind, 'customer'] as $type) {
            foreach (self::customFields($type) as $key => $field) {
                $custom[$key] = ['id' => $field->id, 'on' => $type];
            }
        }
        $fields = [];
        foreach (array_unique($matches[1]) as $name) {
            $key = self::ALIASES[$name] ?? $name;
            if (array_key_exists($key, $values)) {
                $fields[$key] = ['key' => $name, 'label' => $labels[$key] ?? $name, 'value' => $values[$key], 'field_id' => $custom[$key]['id'] ?? null, 'on' => $custom[$key]['on'] ?? null];
            }
        }

        return array_values($fields);
    }

    /** Puts the signer's initials (from the typed name) where the initials fields are. */
    public static function initials(string $content, string $signer): string
    {
        $initials = collect(preg_split('/\s+/u', trim($signer)) ?: [])->filter()->map(fn (string $part) => mb_strtoupper(mb_substr($part, 0, 1)))->implode('');

        return (string) preg_replace('/\{(?:'.implode('|', self::INITIALS).')\}/', $initials !== '' ? e($initials) : '—', $content);
    }

    /** A blank to initial, for copies read or printed before anyone signed. */
    public static function initialBlanks(string $content): string
    {
        return (string) preg_replace('/\{(?:'.implode('|', self::INITIALS).')\}/', '______', $content);
    }

    /** @return array<string, string> */
    private static function values(Agreement $agreement): array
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
            'contract_number' => $agreement->number(),
            'contract_subject' => (string) $agreement->title,
            'contract_contract_value' => '$'.number_format($agreement->value_cents / 100, 2),
            'contract_datestart' => $day($agreement->starts_on),
            'contract_dateend' => $day($agreement->ends_on),
            'proposal_open_till' => $day($agreement->valid_until),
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
                $values[$key] = str_replace("\n", ', ', $value);
            }
        }

        return $values;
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
