<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\LeadStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\CustomerAccountResource;
use App\Http\Resources\CustomerContactResource;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CustomerManagementController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize('pick-customers');
        $input = $request->validate(['q' => ['nullable', 'string', 'max:100'], 'page' => ['sometimes', 'integer', 'min:1']]);
        $accounts = CustomerAccount::query()->addSelect([
            'contacts_count' => User::query()->selectRaw('count(*)')
                ->whereColumn('users.customer_account_id', 'customer_accounts.id')->where('role', UserRole::Customer),
        ]);

        if (($input['q'] ?? '') !== '') {
            $match = '%'.$input['q'].'%';
            $accounts->where(fn (Builder $query) => $query->whereLike('name', $match)->orWhereLike('phone', $match));
        }

        return CustomerAccountResource::collection($accounts->orderBy('name')->orderBy('id')->paginate(20)->withQueryString());
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $account = new CustomerAccount;
        $account->forceFill($request->validate($this->accountRules()))->save();

        return (new CustomerAccountResource($account))->response()->setStatusCode(201);
    }

    public function show(int $customer): CustomerAccountResource
    {
        Gate::authorize('pick-customers');
        $customer = CustomerAccount::findOrFail($customer);

        return new CustomerAccountResource($customer);
    }

    public function update(Request $request, int $customer): CustomerAccountResource
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $customer = CustomerAccount::findOrFail($customer);
        $customer->forceFill($request->validate($this->accountRules()))->save();

        return new CustomerAccountResource($customer);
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
        $data = $request->validate($this->contactRules());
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
            $input = $request->validate($this->contactRules($record));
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

        return response()->json(['data' => [
            'id' => $lead->id,
            'name' => $lead->name,
            'email' => $lead->email,
            'phone' => $lead->phone,
            'customer_id' => CustomerAccount::where('source_lead_id', $lead->id)->value('id'),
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
                'contact' => ['nullable', 'array:name,email,phone,title,password,portal_enabled,portal_permissions'],
            ] + $this->contactRules(prefix: 'contact.', conditional: true));

            $customer = new CustomerAccount;
            $customer->forceFill(Arr::except($input, 'contact') + ['source_lead_id' => $record->id])->save();
            if (! empty($input['contact'])) {
                $this->saveContact($customer, new User, $input['contact']);
            }
            $record->update(['status' => LeadStatus::Won]);

            return [$customer, true];
        }, 3));

        return (new CustomerAccountResource($customer))->response()->setStatusCode($created ? 201 : 200);
    }

    private function accountContacts(CustomerAccount $customer): Builder
    {
        return User::query()->where('customer_account_id', $customer->id)->where('role', UserRole::Customer);
    }

    private function accountRules(): array
    {
        return [
            'name' => ['required', 'string', 'max:200'],
            'phone' => ['nullable', 'string', 'max:50'],
            'billing_address' => ['nullable', 'string', 'max:1000'],
            'service_address' => ['nullable', 'string', 'max:1000'],
        ];
    }

    private function contactRules(?User $contact = null, string $prefix = '', bool $conditional = false): array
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
            $prefix.'password' => [
                'bail', $contact === null ? $required : 'nullable', 'string', 'min:12', 'max:72',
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
        if (isset($data['password'])) {
            $contact->password = $data['password'];
        }
        if (isset($data['password']) || $contact->isDirty('email')) {
            $contact->email_verified_at = null;
            $contact->remember_token = null;
        }
        $contact->save();

        return $contact;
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
