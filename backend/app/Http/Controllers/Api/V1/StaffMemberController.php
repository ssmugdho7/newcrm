<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Notifications\AccountPasswordLink;
use App\Support\Permissions;
use App\Support\Phrases;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Administrators invite staff, change their role and feature grants, and deactivate them. */
class StaffMemberController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('manage-crm');
        $members = User::whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])
            ->orderByRaw('disabled_at is not null')->orderBy('name')->get();

        return response()->json([
            'data' => $members->map(fn (User $member): array => $this->present($member)),
            'permissions' => collect(Permissions::catalog())->map(fn (array $item, string $key): array => ['key' => $key, ...$item])->values(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:254', Rule::unique('users', 'email')],
            ...$this->accessRules(),
        ]);

        $member = new User;
        $member->forceFill([
            'locale' => $input['locale'] ?? 'en',
            'name' => trim($input['name']),
            'email' => Str::lower($input['email']),
            'password' => Str::password(40),
            'role' => UserRole::from($input['role']),
            'permissions' => $this->grants($input),
        ])->save();

        $this->sendInvite($member);

        return response()->json(['data' => $this->present($member)], 201);
    }

    public function update(Request $request, int $member): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = User::whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->findOrFail($member);
        $input = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'active' => ['sometimes', 'boolean'],
            // Only for an imported account that came without a usable email. A set email stays fixed.
            'email' => ['sometimes', 'required', 'email', 'max:254', Rule::unique('users', 'email')->ignore($record->id)],
            ...$this->accessRules(sometimes: true),
        ]);
        if (isset($input['email']) && $record->email !== null && Str::lower($input['email']) !== $record->email) {
            throw ValidationException::withMessages(['email' => 'This staff member already has an email address.']);
        }

        $self = $record->is($request->user());
        if ($self && ((isset($input['role']) && $input['role'] !== UserRole::Admin->value) || (($input['active'] ?? true) === false))) {
            throw ValidationException::withMessages(['role' => 'You cannot remove your own administrator access or deactivate yourself.']);
        }

        $record = DB::transaction(function () use ($record, $input): User {
            // Lock administrators too, so two concurrent edits cannot remove the last one.
            User::where('role', UserRole::Admin->value)->lockForUpdate()->get();
            $locked = User::lockForUpdate()->findOrFail($record->id);
            if (isset($input['name'])) {
                $locked->name = trim($input['name']);
            }
            if (isset($input['email']) && $locked->email === null) {
                $locked->email = Str::lower($input['email']);
            }
            if (isset($input['locale'])) {
                $locked->locale = $input['locale'];
            }
            if (isset($input['role'])) {
                $locked->role = UserRole::from($input['role']);
            }
            if (array_key_exists('permissions', $input) || isset($input['role'])) {
                $locked->permissions = $this->grants(['role' => $locked->role->value, 'permissions' => $input['permissions'] ?? $locked->permissions ?? []]);
            }
            if (array_key_exists('active', $input)) {
                $locked->disabled_at = $input['active'] ? null : ($locked->disabled_at ?? now());
            }

            $otherActiveAdmins = User::where('role', UserRole::Admin->value)->whereNull('disabled_at')->whereKeyNot($locked->id)->count();
            if ($otherActiveAdmins === 0 && ($locked->role !== UserRole::Admin || $locked->disabled_at !== null)) {
                throw ValidationException::withMessages(['role' => 'The workspace needs at least one active administrator.']);
            }

            $locked->save();
            if ($locked->disabled_at !== null) {
                $locked->tokens()->delete();
            }

            return $locked;
        });

        return response()->json(['data' => $this->present($record)]);
    }

    public function resendInvite(int $member): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = User::whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')->findOrFail($member);
        if ($record->email === null) {
            throw ValidationException::withMessages(['email' => 'Add an email address before sending a password link.']);
        }
        $this->sendInvite($record);

        return response()->json(['message' => Phrases::error("We sent {$record->name} a link to choose a password.")], 202);
    }

    /** @return array<string, list<mixed>> */
    private function accessRules(bool $sometimes = false): array
    {
        $required = $sometimes ? ['sometimes', 'required'] : ['required'];

        return [
            'role' => [...$required, Rule::in([UserRole::Admin->value, UserRole::Staff->value])],
            // The language of their screens and emails, the invitation included.
            'locale' => ['sometimes', Rule::in(User::LOCALES)],
            'permissions' => ['sometimes', 'array', 'max:'.count(Permissions::keys())],
            'permissions.*' => ['string', 'distinct', Rule::in(Permissions::keys())],
        ];
    }

    /**
     * Administrators hold every grant implicitly, so their stored list is cleared.
     *
     * @param  array{role: string, permissions?: list<string>|null}  $input
     * @return list<string>
     */
    private function grants(array $input): array
    {
        if ($input['role'] === UserRole::Admin->value) {
            return [];
        }
        $grants = array_intersect(Permissions::keys(), $input['permissions'] ?? []);

        // A see-only grant is redundant next to its manage grant.
        return array_values(array_filter($grants, fn (string $grant): bool => ! isset(Permissions::IMPLIED_BY[$grant]) || ! in_array(Permissions::IMPLIED_BY[$grant], $grants, true)));
    }

    private function sendInvite(User $member): void
    {
        $token = Password::broker()->createToken($member);
        $member->notify(new AccountPasswordLink($token, 'invite'));
    }

    /** @return array<string, mixed> */
    private function present(User $member): array
    {
        return [
            'id' => $member->id,
            'name' => $member->name,
            'email' => $member->email,
            'role' => $member->role->value,
            'locale' => $member->locale === 'es' ? 'es' : 'en',
            'active' => $member->disabled_at === null,
            // What was granted, so a manage grant doesn't also tick its see-only box. Administrators hold everything.
            'permissions' => $member->isAdmin() ? $member->effectivePermissions() : array_values(array_intersect(Permissions::keys(), $member->permissions ?? [])),
            'two_factor_enabled' => $member->hasTwoFactor(),
        ];
    }
}
