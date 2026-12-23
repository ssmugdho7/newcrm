<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CustomerAccount;
use App\Models\User;
use App\Support\CsvTable;
use App\Support\CustomerList;
use App\Support\Permissions;
use App\Support\Phrases;
use App\Support\PortalPermissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Imports customers, each with one contact, from a spreadsheet saved as CSV. Nobody gets portal access or an email. */
class CustomerImportController extends Controller
{
    public const MAX_ROWS = 2000;

    /** Column headings we recognise, lower-cased, mapped to fields. */
    private const HEADINGS = [
        'name' => 'name', 'customer' => 'name', 'customer name' => 'name', 'company' => 'name', 'company name' => 'name',
        'contact' => 'contact_name', 'contact name' => 'contact_name', 'primary contact' => 'contact_name', 'full name' => 'contact_name',
        'first name' => 'first_name', 'firstname' => 'first_name', 'last name' => 'last_name', 'lastname' => 'last_name',
        'email' => 'email', 'email address' => 'email', 'e-mail' => 'email', 'primary email' => 'email',
        'position' => 'title', 'title' => 'title', 'job title' => 'title',
        'contact phone' => 'contact_phone', 'contact phonenumber' => 'contact_phone',
        'phone' => 'phone', 'phonenumber' => 'phone', 'phone number' => 'phone', 'mobile' => 'phone',
        'website' => 'website',
        'address' => 'address', 'street' => 'address', 'street address' => 'address', 'billing address' => 'address', 'billing street' => 'address',
        'city' => 'city', 'billing city' => 'city', 'state' => 'state', 'billing state' => 'state', 'zip' => 'zip', 'zip code' => 'zip', 'billing zip' => 'zip', 'postal code' => 'zip',
        'service address' => 'service_address', 'property address' => 'service_address', 'shipping address' => 'service_address',
        'home or business' => 'kind', 'type' => 'kind',
    ];

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $input = $request->validate([
            'file' => ['required', 'file', 'max:2048', 'mimetypes:text/plain,text/csv,application/csv,application/vnd.ms-excel'],
            'group_ids' => ['sometimes', 'array', 'list', 'max:50'],
            'group_ids.*' => ['integer', 'distinct', 'exists:customer_groups,id'],
            'dry_run' => ['sometimes', 'boolean'],
        ]);
        [$columns, $rows] = CsvTable::read($request->file('file')->getRealPath(), self::HEADINGS, self::MAX_ROWS);
        abort_if(array_intersect(['name', 'contact_name', 'first_name'], $columns) === [], 422, 'The file needs a "Name" or "Company" column.');
        abort_if(count($rows) > self::MAX_ROWS, 422, 'Import up to '.self::MAX_ROWS.' customers at a time.');

        $emails = User::query()->whereNotNull('email')->pluck('email')->map(fn (string $email): string => Str::lower($email))->flip()->all();
        $names = CustomerAccount::query()->pluck('name')->map(fn (string $name): string => Str::lower($name))->flip()->all();
        $ready = $skipped = [];
        foreach ($rows as $line => $cells) {
            $values = CsvTable::values($columns, $cells);
            if ($values === []) {
                continue;
            }
            [$customer, $contact, $error] = $this->customer($values);
            if ($error === null) {
                $error = match (true) {
                    isset($names[Str::lower($customer['name'])]) => 'A customer with this name already exists.',
                    isset($contact['email'], $emails[$contact['email']]) => 'That email already belongs to a CRM user.',
                    default => null,
                };
            }
            if ($error !== null) {
                $skipped[] = ['row' => $line, 'name' => Str::limit($values['name'] ?? $values['contact_name'] ?? '', 60), 'reason' => Phrases::error($error)];

                continue;
            }
            $names[Str::lower($customer['name'])] = true;
            isset($contact['email']) && $emails[$contact['email']] = true;
            $ready[] = [$customer, $contact];
        }

        $dry = (bool) ($input['dry_run'] ?? false);
        if (! $dry) {
            DB::transaction(function () use ($ready, $input): void {
                foreach ($ready as [$values, $person]) {
                    $account = new CustomerAccount;
                    $account->forceFill($values)->save();
                    $account->groups()->attach($input['group_ids'] ?? []);
                    if ($person !== []) {
                        $contact = new User;
                        $contact->forceFill($person + ['customer_account_id' => $account->id, 'role' => UserRole::Customer, 'password' => Str::password(40),
                            'portal_access_disabled_at' => now(), 'portal_permissions' => PortalPermissions::keys()])->save();
                    }
                }
            });
        }

        return response()->json(['data' => [
            'dry_run' => $dry, 'ready' => count($ready), 'created' => $dry ? 0 : count($ready),
            'skipped' => array_slice($skipped, 0, 200), 'skipped_count' => count($skipped),
            'columns' => array_values(array_unique(array_filter($columns))),
        ]]);
    }

    /**
     * @param  array<string, string>  $values
     * @return array{0: array<string, mixed>, 1: array<string, mixed>, 2: ?string}
     */
    private function customer(array $values): array
    {
        $person = $values['contact_name'] ?? trim(($values['first_name'] ?? '').' '.($values['last_name'] ?? ''));
        $place = trim(implode(' ', array_filter([trim(implode(', ', array_filter([$values['city'] ?? null, $values['state'] ?? null], 'filled'))), $values['zip'] ?? null], 'filled')));
        $website = $values['website'] ?? null;
        $kind = Str::lower($values['kind'] ?? '');
        $validator = Validator::make([
            'name' => $values['name'] ?? $person, 'phone' => $values['phone'] ?? null, 'service_address' => $values['service_address'] ?? null,
            'billing_address' => implode("\n", array_filter([$values['address'] ?? null, $place], 'filled')) ?: null,
            'website' => $website === null || preg_match('~^https?://~i', $website) ? $website : 'https://'.$website,
            'kind' => match (true) {
                in_array($kind, ['home', 'residential', 'homeowner'], true) => 'home', in_array($kind, ['business', 'commercial', 'company'], true) => 'business', default => null,
            },
            'contact_name' => $person !== '' ? $person : ($values['name'] ?? null), 'email' => isset($values['email']) ? Str::lower($values['email']) : null,
            'contact_phone' => $values['contact_phone'] ?? $values['phone'] ?? null, 'contact_title' => $values['title'] ?? null,
        ], [
            'name' => ['required', 'string', 'max:200'], 'phone' => ['nullable', 'string', 'max:50'], 'billing_address' => ['nullable', 'string', 'max:1000'], 'service_address' => ['nullable', 'string', 'max:1000'],
            'website' => ['nullable', 'string', 'max:255', 'url:http,https'], 'kind' => ['nullable', Rule::in(CustomerList::KINDS)],
            'contact_name' => ['nullable', 'string', 'max:200'], 'email' => ['nullable', 'email:rfc', 'max:254'], 'contact_phone' => ['nullable', 'string', 'max:50'], 'contact_title' => ['nullable', 'string', 'max:100'],
        ]);
        if ($validator->fails()) {
            return [[], [], $validator->errors()->first()];
        }
        $data = $validator->validated();
        // Without a person or an email there is nobody to add.
        $contact = $person === '' && $data['email'] === null ? [] : ['name' => $data['contact_name'], 'email' => $data['email'], 'contact_phone' => $data['contact_phone'], 'contact_title' => $data['contact_title']];

        return [array_intersect_key($data, array_flip(['name', 'phone', 'billing_address', 'service_address', 'website', 'kind'])), $contact, null];
    }
}
