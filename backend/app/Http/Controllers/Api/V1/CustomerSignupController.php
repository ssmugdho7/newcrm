<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\RecordActivity;
use App\Models\User;
use App\Notifications\CustomerWelcomeMail;
use App\Support\CustomerSignup;
use App\Support\PortalPermissions;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Customers create their own portal account (legacy Perfex "allow registration"). Off until an administrator
 * installs the Customer sign-up add-on. As in the old CRM, the account works straight away: a new customer
 * account with this person as its contact, every portal right, a welcome email, and a notice to administrators.
 */
class CustomerSignupController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json(['data' => CustomerSignup::settings()]);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless(CustomerSignup::enabled(), 404);
        if ($request->filled('email')) {
            $request->merge(['email' => Str::lower(trim((string) $request->input('email')))]);
        }
        $input = $request->validate([
            'name' => ['required', 'string', 'max:200'],
            'company' => ['nullable', 'string', 'max:200'],
            'email' => ['required', 'string', 'email:rfc', 'max:254', Rule::unique('users', 'email')],
            'phone' => ['required', 'string', 'max:50', function (string $attribute, string $value, Closure $fail): void {
                if (strlen(preg_replace('/\D/', '', $value) ?? '') < 7) {
                    $fail('Enter a phone number we can call.');
                }
            }],
            'address' => ['required', 'string', 'max:255'],
            'city' => ['required', 'string', 'max:100'],
            'state' => ['required', 'string', 'max:100'],
            'zip' => ['required', 'string', 'max:20'],
            'locale' => ['nullable', 'string', Rule::in(User::LOCALES)],
            'password' => ['bail', 'required', 'string', 'min:12', 'max:72', 'confirmed', function (string $attribute, string $value, Closure $fail): void {
                if (strlen($value) > 72) {
                    $fail('Use a password that is no more than 72 bytes.');
                }
            }],
            // People never see this field, so a value means a form-filling bot.
            'company_website' => ['nullable', 'string', 'max:255'],
        ], [
            'email.unique' => 'An account already uses this email. Sign in, or reset your password if you forgot it.',
            'password.min' => 'Use at least 12 characters.',
            'password.confirmed' => 'The two passwords don\'t match.',
        ]);
        if (filled($input['company_website'] ?? null)) {
            Log::notice('Customer sign-up refused: spam trap filled', ['ip' => $request->ip()]);
            throw ValidationException::withMessages(['name' => 'We couldn\'t create the account. Please try again.']);
        }

        $clean = fn (?string $value): ?string => filled($value) ? trim(preg_replace('/\s+/', ' ', $value) ?? '') : null;
        $address = $clean($input['address'])."\n".$clean($input['city']).', '.$clean($input['state']).' '.$clean($input['zip']);
        $contact = DB::transaction(function () use ($input, $clean, $address): User {
            $account = new CustomerAccount;
            $account->forceFill([
                'name' => $clean($input['company'] ?? null) ?? $clean($input['name']),
                'phone' => $clean($input['phone']),
                'billing_address' => $address,
                'service_address' => $address,
            ])->save();

            $contact = new User;
            $contact->forceFill([
                'customer_account_id' => $account->id,
                'role' => UserRole::Customer,
                'name' => $clean($input['name']),
                'email' => $input['email'],
                'contact_phone' => $clean($input['phone']),
                'password' => $input['password'],
                'portal_permissions' => PortalPermissions::keys(),
                'locale' => $input['locale'] ?? 'en',
            ])->save();

            RecordActivity::record('customer', $account->id, 'registered', "{$contact->name} created this account in the customer portal", actorName: $contact->name);
            $admins = User::query()->where('role', UserRole::Admin)->whereNull('disabled_at')->pluck('id');
            CrmNotification::send($admins, null, 'customer', "New customer sign-up: {$account->name}",
                "{$contact->name} ({$contact->email}) created a portal account.", "/admin/customers/{$account->id}");

            return $contact;
        }, 3);
        $contact->notify(new CustomerWelcomeMail);
        Log::info('Customer signed up in the portal', ['user' => $contact->id, 'customer' => $contact->customer_account_id]);

        return AuthController::finishSignIn($contact->fresh(), false)->setStatusCode(201);
    }
}
