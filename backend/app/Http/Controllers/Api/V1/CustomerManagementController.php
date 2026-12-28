<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\CustomerAccountResource;
use App\Http\Resources\CustomerContactResource;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Lead;
use App\Models\RecordActivity;
use App\Models\RecordNote;
use App\Models\RecordTag;
use App\Models\User;
use App\Notifications\AccountPasswordLink;
use App\Support\CustomerList;
use App\Support\CustomFieldRecord;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CustomerManagementController extends Controller
{
    private const LABELS = ['groups:id,name', 'managers:id,name'];

    private const GROUP_LIST = ['array', 'list', 'max:50'];

    private const GROUP = ['integer', 'distinct', 'exists:customer_groups,id'];

    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize('pick-customers');
        $input = $request->validate(CustomerList::rules() + [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 20, 25, 50, 100, 500])],
            // What the Customers page shows besides what a picker needs.
            'details' => ['sometimes', 'boolean'],
        ]);
        $details = (bool) ($input['details'] ?? false);
        abort_if($details && ! $request->user()->hasPermission(Permissions::CUSTOMERS_MANAGE), 403);
        $accounts = self::filtered($request->user(), $input);
        $accounts->with($details ? [...self::LABELS, 'contacts'] : self::LABELS)->withCount('contacts');
        CustomerList::sort($accounts, $input);
        $page = $accounts->paginate((int) ($input['per_page'] ?? 20))->withQueryString();
        if (! $details) {
            return CustomerAccountResource::collection($page);
        }
        $tags = RecordTag::namesFor('customer', $page->getCollection()->pluck('id')->all());
        $page->getCollection()->each(fn (CustomerAccount $row) => $row->setAttribute('tag_names', $tags[$row->id] ?? []));
        // Before the collection below turns the rows into resources.
        $fields = CustomFieldRecord::columns('customer', $page->getCollection());

        return CustomerAccountResource::collection($page)->additional(['fields' => $fields]);
    }

    /**
     * The customers the filters leave, with what they were billed and owe for people who may see sales.
     *
     * @param  array<string, mixed>  $input
     */
    public static function filtered(User $viewer, array $input): Builder
    {
        $accounts = CustomerAccount::query()->select('customer_accounts.*');
        CustomerList::apply($accounts, $input, $viewer);
        RecordTag::filter($accounts, $viewer, $input['tag'] ?? null, 'customer');
        if ($viewer->hasPermission(Permissions::SALES_VIEW)) {
            CustomerList::withMoney($accounts);
        }

        return $accounts;
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $account = $this->saveAccount(new CustomerAccount, $request->validate($this->accountRules()));

        return (new CustomerAccountResource($account))->response()->setStatusCode(201);
    }

    public function show(int $customer): CustomerAccountResource
    {
        Gate::authorize('pick-customers');
        $customer = CustomerAccount::with([...self::LABELS, 'contacts'])->findOrFail($customer);

        return new CustomerAccountResource($customer);
    }

    /** Sets the customer's groups and account managers; newly added managers get a notification. */
    public function assignments(Request $request, int $customer): CustomerAccountResource
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $input = $request->validate([
            'group_ids' => ['present', ...self::GROUP_LIST],
            'group_ids.*' => self::GROUP,
            'manager_ids' => ['present', 'array', 'list', 'max:50'],
            'manager_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
        ]);
        $account = DB::transaction(function () use ($input, $customer, $request): CustomerAccount {
            $account = CustomerAccount::query()->lockForUpdate()->findOrFail($customer);
            $account->groups()->sync($input['group_ids']);
            // Managers who stay keep the date they were first assigned.
            $current = $account->managers()->pluck('users.id')->all();
            $added = array_values(array_diff($input['manager_ids'], $current));
            $account->managers()->detach(array_diff($current, $input['manager_ids']));
            $account->managers()->attach(collect($added)->mapWithKeys(fn (int $id): array => [$id => ['assigned_at' => now()]])->all());
            CrmNotification::send($added, $request->user(), 'customer.manager',
                "You're an account manager for {$account->name}", null, "/admin/customers/{$account->id}");

            return $account;
        });

        return new CustomerAccountResource($account->load(self::LABELS));
    }

    public function update(Request $request, int $customer): CustomerAccountResource
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $account = $this->saveAccount(CustomerAccount::findOrFail($customer), $request->validate($this->accountRules()));

        return new CustomerAccountResource($account);
    }

    public function contacts(Request $request, int $customer): AnonymousResourceCollection
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $customer = CustomerAccount::findOrFail($customer);
        $request->validate(['page' => ['sometimes', 'integer', 'min:1']]);

        return CustomerContactResource::collection($this->accountContacts($customer)->orderBy('name')->orderBy('id')->paginate(20));
    }

    public function contact(int $customer, int $contact): CustomerContactResource
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $customer = CustomerAccount::findOrFail($customer);

        return new CustomerContactResource($this->accountContacts($customer)->findOrFail($contact));
    }

    public function createContact(Request $request, int $customer): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $customer = CustomerAccount::findOrFail($customer);
        $this->normalizeEmail($request, 'email');
        $data = $request->validate($this->contactRules($request));
        $contact = $this->withUniqueEmail('email', fn () => $this->saveContact($customer, new User, $data));

        return (new CustomerContactResource($contact))->response()->setStatusCode(201);
    }

    public function updateContact(Request $request, int $customer, int $contact): CustomerContactResource
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $customer = CustomerAccount::findOrFail($customer);
        $this->normalizeEmail($request, 'email');
        $updated = $this->withUniqueEmail('email', fn () => DB::transaction(function () use ($request, $customer, $contact): User {
            $record = $this->accountContacts($customer)->lockForUpdate()->findOrFail($contact);
            $input = $request->validate($this->contactRules($request, $record));
            $shouldRevoke = (bool) $input['portal_enabled'] !== ($record->portal_access_disabled_at === null)
                || $record->email !== $input['email']
                || isset($input['password']);
            $updated = $this->saveContact($customer, $record, $input);
            if ($shouldRevoke) {
                $updated->tokens()->delete();
            }

            return $updated;
        }, 3));

        return new CustomerContactResource($updated);
    }

    public function conversion(int $lead): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $lead = Lead::findOrFail($lead);

        // As in the old CRM, the customer starts with the lead's company (or name), phone and address.
        $place = trim(implode(' ', array_filter([trim(implode(', ', array_filter([$lead->city, $lead->state], 'filled'))), $lead->zip], 'filled')));
        $address = implode("\n", array_filter([$lead->address, $place, $lead->country], 'filled'));

        return response()->json(['data' => [
            'id' => $lead->id,
            'name' => $lead->name,
            'company' => filled($lead->company) ? $lead->company : null,
            'email' => $lead->email,
            'phone' => $lead->phone,
            'address' => $address !== '' ? Str::limit($address, 1000, '') : null,
            'customer_id' => CustomerAccount::where('source_lead_id', $lead->id)->value('id'),
            'website' => preg_match('~^https?://~i', (string) $lead->website) === 1 ? $lead->website : null,
            'title' => $lead->title,
            'notes' => $lead->notes()->count(),
            // The lead's own fields, and where each could go. A field of the same name is offered first.
            'fields' => $this->leadFields($lead)->map(fn (string $value, int $id): array => ['id' => $id, 'name' => CustomField::query()->whereKey($id)->value('name'), 'value' => Str::limit($value, 200)])->values(),
            'targets' => CustomField::query()->whereIn('record_type', ['customer', 'contact'])->where('hidden', false)->where('sensitive', false)->orderBy('position')->orderBy('id')
                ->get(['id', 'record_type', 'name']),
        ]]);
    }

    public function convert(Request $request, int $lead): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $this->normalizeEmail($request, 'contact.email');

        [$customer, $created] = $this->withUniqueEmail('contact.email', fn () => DB::transaction(function () use ($request, $lead): array {
            $record = Lead::query()->lockForUpdate()->findOrFail($lead);
            $existing = CustomerAccount::where('source_lead_id', $record->id)->first();
            if ($existing) {
                return [$existing, false];
            }

            $input = $request->validate($this->accountRules() + [
                'copy_notes' => ['sometimes', 'boolean'],
                // Lead field => field of the customer or the contact.
                'fields' => ['sometimes', 'array', 'max:200'],
                'fields.*' => ['integer', Rule::exists('custom_fields', 'id')->whereIn('record_type', ['customer', 'contact'])->where('hidden', false)],
                'contact' => ['nullable', 'array:name,email,phone,title,password,portal_enabled,portal_permissions,locale,send_invite'],
            ] + $this->contactRules($request, prefix: 'contact.', conditional: true));

            $customer = $this->saveAccount(new CustomerAccount, Arr::except($input, ['contact', 'copy_notes', 'fields']) + ['source_lead_id' => $record->id]);
            $contact = null;
            if (! empty($input['contact'])) {
                $contact = new User;
                $this->saveContact($customer, $contact, $input['contact']);
            }
            $this->carryOver($record, $customer, $contact?->exists ? $contact : null, $input, $request->user());
            RecordActivity::record('lead', $record->id, 'converted', "Converted the lead to customer {$customer->name}");
            $record->update(['status' => 'won']);

            return [$customer, true];
        }, 3));

        return (new CustomerAccountResource($customer))->response()->setStatusCode($created ? 201 : 200);
    }

    /** What the lead's own fields hold, by field. @return Collection<int, string> */
    private function leadFields(Lead $lead): Collection
    {
        $fields = CustomFieldRecord::fields('lead')->where('sensitive', false)->pluck('id');

        return CustomFieldValue::query()->whereIn('custom_field_id', $fields)->where('record_id', $lead->id)->get()->pluck('value', 'custom_field_id');
    }

    /**
     * The lead's files and to-dos follow it to the customer. Its notes and fields do when asked.
     *
     * @param  array<string, mixed>  $input
     */
    private function carryOver(Lead $lead, CustomerAccount $customer, ?User $contact, array $input, User $by): void
    {
        $lead->files()->whereNull('customer_account_id')->update(['customer_account_id' => $customer->id]);
        $lead->tasks()->whereNull('project_id')->whereNull('customer_account_id')->update(['customer_account_id' => $customer->id]);
        if ($input['copy_notes'] ?? false) {
            foreach ($lead->notes()->where('is_private', false)->orderBy('id')->get() as $note) {
                $copy = new RecordNote;
                $copy->timestamps = false;
                $copy->forceFill(['subject_type' => 'customer', 'subject_id' => $customer->id, 'title' => $note->title, 'body' => $note->body, 'body_html' => $note->body_html, 'kind' => $note->kind, 'priority' => $note->priority, 'color' => $note->color,
                    'user_id' => $note->user_id ?? $by->id, 'created_at' => $note->created_at, 'updated_at' => $note->created_at])->save();
            }
        }
        $values = $this->leadFields($lead);
        $targets = CustomField::query()->whereKey($input['fields'] ?? [])->get()->keyBy('id');
        foreach ($input['fields'] ?? [] as $from => $to) {
            $record = $targets[$to]->record_type === 'customer' ? $customer->id : $contact?->id;
            // A choice that isn't in the new field's list, or words in a number field, stay on the lead.
            [$text, $error] = $record === null || ! isset($values[$from]) ? [null, null] : $targets[$to]->clean($targets[$to]->type === 'multiselect' ? explode("\n", $values[$from]) : $values[$from], null);
            if ($text !== null && $error === null) {
                CustomFieldValue::query()->updateOrCreate(['custom_field_id' => $to, 'record_id' => $record], ['value' => $text, 'updated_by' => $by->id]);
            }
        }
    }

    private function accountContacts(CustomerAccount $customer): Builder
    {
        return User::query()->where('customer_account_id', $customer->id)->where('role', UserRole::Customer)->whereNull('disabled_at');
    }

    /** @param  array<string, mixed>  $values  What accountRules() let through */
    private function saveAccount(CustomerAccount $account, array $values): CustomerAccount
    {
        return DB::transaction(function () use ($account, $values): CustomerAccount {
            $account->forceFill(Arr::except($values, 'group_ids'))->save();
            if (isset($values['group_ids'])) {
                $account->groups()->sync($values['group_ids']);
            }

            return $account;
        });
    }

    private function accountRules(): array
    {
        return [
            'name' => ['required', 'string', 'max:200'],
            'phone' => ['nullable', 'string', 'max:50'],
            'billing_address' => ['nullable', 'string', 'max:1000'],
            'service_address' => ['nullable', 'string', 'max:1000'],
            'website' => ['sometimes', 'nullable', 'string', 'max:255', 'url:http,https'],
            'kind' => ['sometimes', 'nullable', Rule::in(CustomerList::KINDS)],
            // The groups the customer is in. Left out, they stay as they are.
            'group_ids' => ['sometimes', ...self::GROUP_LIST],
            'group_ids.*' => self::GROUP,
        ];
    }

    private function contactRules(Request $request, ?User $contact = null, string $prefix = '', bool $conditional = false): array
    {
        $unique = Rule::unique('users', 'email');
        if ($contact !== null) {
            $unique->ignore($contact->id);
        }
        $required = $conditional ? 'required_with:contact' : 'required';

        return [
            $prefix.'name' => [$required, 'string', 'max:200'],
            $prefix.'email' => [$required, 'string', 'email:rfc', 'max:254', $unique],
            $prefix.'phone' => ['nullable', 'string', 'max:50'],
            $prefix.'title' => ['nullable', 'string', 'max:100'],
            $prefix.'portal_enabled' => [$required, 'boolean'],
            // Omitted on a new contact means every right, as the legacy add-contact form preselects them.
            $prefix.'portal_permissions' => ['sometimes', 'array', 'max:'.count(PortalPermissions::keys())],
            $prefix.'portal_permissions.*' => ['string', 'distinct', Rule::in(PortalPermissions::keys())],
            // The portal language; left out keeps the current one (English for a new contact).
            $prefix.'locale' => ['sometimes', 'string', Rule::in(User::LOCALES)],
            // The one to call first, shown on the list.
            $prefix.'primary' => ['sometimes', 'boolean'],
            // Emails a link to choose a password, instead of a password typed here.
            $prefix.'send_invite' => ['sometimes', 'boolean'],
            $prefix.'password' => [
                'bail', Rule::requiredIf($contact === null && (! $conditional || filled($request->input('contact')))
                    && $request->boolean($prefix.'portal_enabled') && ! $request->boolean($prefix.'send_invite')), 'nullable', 'string', 'min:12', 'max:72',
                function (string $attribute, string $value, Closure $fail): void {
                    if (strlen($value) > 72) {
                        $fail('Use a password that is no more than 72 bytes.');
                    }
                },
            ],
        ];
    }

    private function normalizeEmail(Request $request, string $field): void
    {
        $email = $request->input($field);
        if (! is_string($email)) {
            return;
        }
        if ($field === 'contact.email') {
            $contact = $request->input('contact');
            $contact['email'] = Str::lower($email);
            $request->merge(['contact' => $contact]);
        } else {
            $request->merge(['email' => Str::lower($email)]);
        }
    }

    private function saveContact(CustomerAccount $customer, User $contact, array $data): User
    {
        $contact->forceFill([
            'customer_account_id' => $customer->id,
            'role' => UserRole::Customer,
            'name' => $data['name'],
            'email' => $data['email'],
            'contact_phone' => $data['phone'] ?? null,
            'contact_title' => $data['title'] ?? null,
            'portal_access_disabled_at' => $data['portal_enabled'] ? null : ($contact->portal_access_disabled_at ?? now()),
        ]);
        if (array_key_exists('portal_permissions', $data)) {
            $contact->portal_permissions = PortalPermissions::normalize($data['portal_permissions']);
        } elseif (! $contact->exists) {
            $contact->portal_permissions = PortalPermissions::keys();
        }
        if (isset($data['locale'])) {
            $contact->locale = $data['locale'];
        }
        if (isset($data['password'])) {
            $contact->password = $data['password'];
        }
        if (! $contact->exists && ! isset($data['password'])) {
            // Nobody knows this one. The contact chooses their own from the link.
            $contact->password = Str::password(40);
        }
        if (isset($data['password']) || $contact->isDirty('email')) {
            $contact->email_verified_at = null;
            $contact->remember_token = null;
        }
        $contact->save();
        if (isset($data['primary']) && ($data['primary'] || $customer->primary_contact_id === $contact->id)) {
            $customer->forceFill(['primary_contact_id' => $data['primary'] ? $contact->id : null])->save();
        }
        if (($data['send_invite'] ?? false) && $data['portal_enabled']) {
            DB::afterCommit(fn () => self::invite($contact));
        }

        return $contact;
    }

    /** Emails the contact a link to choose their portal password. */
    public static function invite(User $contact): void
    {
        $contact->notify(new AccountPasswordLink(Password::broker()->createToken($contact), 'contact'));
    }

    private function withUniqueEmail(string $field, callable $save): mixed
    {
        try {
            return $save();
        } catch (UniqueConstraintViolationException $error) {
            if (! str_contains($error->getMessage(), 'users_email_unique') && ! str_contains($error->getMessage(), 'users.email')) {
                throw $error;
            }

            throw ValidationException::withMessages([$field => 'That email already belongs to a CRM user.']);
        }
    }
}
