<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Middleware\EnsureAccountActive;
use App\Http\Resources\CustomerContactResource;
use App\Models\CustomerAccount;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Every contact of every customer in one list, removing one, their password link, and seeing the portal as they do. */
class CustomerContactController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    /** How long an administrator can look at the portal as a contact before it closes by itself. */
    private const VISIT_MINUTES = 30;

    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $input = $request->validate(self::rules() + [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 20, 25, 50, 100, 500])],
        ]);

        return CustomerContactResource::collection(self::filtered($input)->paginate((int) ($input['per_page'] ?? 25))->withQueryString());
    }

    public function export(Request $request): Response
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $input = $request->validate(self::rules());
        $day = fn ($moment): ?string => $moment?->setTimezone(BusinessDay::ZONE)->toDateString();
        $lines = [['Name', 'Email', 'Customer', 'Phone', 'Job title', 'Primary', 'Portal access', 'Last sign-in', 'Date created']];
        foreach (self::filtered($input)->limit(self::EXPORT_LIMIT)->get() as $contact) {
            $lines[] = [$contact->name, $contact->email, $contact->customerAccount->name, $contact->contact_phone, $contact->contact_title, (int) ($contact->chosen_contact_id ?? $contact->first_contact_id) === $contact->id ? 'Yes' : 'No',
                $contact->portal_access_disabled_at === null && $contact->customerAccount->disabled_at === null ? 'Yes' : 'No', $day($contact->last_login_at), $day($contact->created_at)];
        }

        return CsvFile::download('contacts', $lines);
    }

    /** Takes the contact off the account. What they signed or wrote stays, with their name. */
    public function destroy(Request $request, int $customer, int $contact): Response
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $request->validate(['confirmation' => ['required', Rule::in(['DELETE'])]]);
        $person = $this->contact($customer, $contact);
        CustomerAccount::query()->whereKey($customer)->where('primary_contact_id', $person->id)->update(['primary_contact_id' => null]);
        // The address is free again, so the same person can be added to another customer.
        $person->forceFill(['disabled_at' => now(), 'email' => null, 'remember_token' => null])->save();
        $person->tokens()->delete();

        return response()->noContent();
    }

    /** Emails a link to choose a password. */
    public function invite(int $customer, int $contact): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $person = $this->contact($customer, $contact);
        abort_if($person->email === null, 409, 'Add an email address before sending a password link.');
        abort_if($person->isDisabled(), 409, 'Turn on portal access before sending a password link.');
        CustomerManagementController::invite($person);

        return response()->json(['data' => ['sent' => true]]);
    }

    /** A short session for looking at the portal as this contact. It can read, never change anything (EnsureAccountActive). */
    public function visit(int $customer, int $contact): JsonResponse
    {
        Gate::authorize('manage-crm');
        $person = $this->contact($customer, $contact);
        abort_if($person->isDisabled(), 409, 'This contact can’t open the portal. Turn on their portal access first.');
        $token = $person->createToken(EnsureAccountActive::PORTAL_VISIT, ['*'], now()->addMinutes(self::VISIT_MINUTES));

        return response()->json(['data' => ['token' => $token->plainTextToken, 'expires_in' => self::VISIT_MINUTES * 60]])->header('Cache-Control', 'no-store');
    }

    /** @return array<string, mixed> */
    private static function rules(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:100'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'state' => ['nullable', Rule::in(['active', 'inactive', 'signed_in', 'never'])],
            'sort' => ['nullable', Rule::in(['name', 'email', 'customer', 'last_login_at', 'created_at'])],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /** @param array<string, mixed> $input */
    private static function filtered(array $input): Builder
    {
        $account = fn (string $column) => CustomerAccount::query()->select($column)->whereColumn('customer_accounts.id', 'users.customer_account_id');
        // The primary contact is the chosen person, or else the account's first one.
        $first = User::query()->from('users as others')->selectRaw('min(others.id)')->whereColumn('others.customer_account_id', 'users.customer_account_id')->where('others.role', UserRole::Customer)->whereNull('others.disabled_at');
        $query = User::query()->select('users.*')->addSelect(['chosen_contact_id' => $account('primary_contact_id'), 'first_contact_id' => $first])
            ->where('role', UserRole::Customer)->whereNotNull('customer_account_id')->whereNull('disabled_at')->with('customerAccount:id,name,disabled_at');
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $any) => $any->whereLike('name', $match)->orWhereLike('email', $match)->orWhereLike('contact_phone', $match)
                ->orWhereHas('customerAccount', fn (Builder $one) => $one->whereLike('name', $match)));
        }
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        match ($input['state'] ?? null) {
            'active' => $query->whereNull('portal_access_disabled_at')->whereHas('customerAccount', fn (Builder $one) => $one->whereNull('disabled_at')),
            'inactive' => $query->where(fn (Builder $any) => $any->whereNotNull('portal_access_disabled_at')->orWhereHas('customerAccount', fn (Builder $one) => $one->whereNotNull('disabled_at'))),
            'signed_in' => $query->whereNotNull('last_login_at'),
            'never' => $query->whereNull('last_login_at'),
            default => null,
        };
        $direction = $input['direction'] ?? 'asc';
        match ($sort = $input['sort'] ?? 'name') {
            'customer' => $query->orderBy($account('name'), $direction),
            'email', 'last_login_at' => $query->orderByRaw($sort.' is null')->orderBy($sort, $direction),
            default => $query->orderBy($sort, $direction),
        };

        return $query->orderBy('users.id');
    }

    private function contact(int $customer, int $contact): User
    {
        return User::query()->where('customer_account_id', $customer)->where('role', UserRole::Customer)->whereNull('disabled_at')->findOrFail($contact);
    }
}
