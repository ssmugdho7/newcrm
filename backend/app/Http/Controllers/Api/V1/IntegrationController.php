<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\BankConnection;
use App\Models\IntegrationCredential;
use App\Support\Integrations\Integrations;
use App\Support\Legacy\LegacyPassword;
use App\Support\Phrases;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/** Keys for outside services, typed in on the Add-ons page. Administrators only; secrets are write-only. */
class IntegrationController extends Controller
{
    /** The scheduler stamps the time here every minute (routes/console.php). */
    public const HEARTBEAT = 'crm:scheduler-heartbeat';

    public function googleSignIn(): JsonResponse
    {
        return response()->json(['data' => ['client_id' => GoogleSignInController::configured() ? (string) Integrations::value('services.google.client_id') : null]]);
    }

    public function index(Request $request): JsonResponse
    {
        $this->requireAdmin($request);
        $saved = IntegrationCredential::query()->with('editor:id,name')->get()->keyBy('provider');

        $beat = Cache::get(self::HEARTBEAT);

        return response()->json([
            'data' => collect(array_keys(Integrations::catalog()))
                ->map(fn (string $provider) => Integrations::present($provider, $saved->get($provider)))->values()->all(),
            'meta' => [
                'jobs_running' => is_int($beat) && $beat > now()->subMinutes(20)->getTimestamp(),
                'email_ready' => ! in_array(config('mail.default'), ['log', 'array', null, ''], true),
            ],
        ]);
    }

    /**
     * Saves a service's keys as one set (never mixed with .env keys), after asking the service whether it
     * accepts them: keys it turns down are not saved, so working keys aren't replaced by wrong ones.
     */
    public function update(Request $request, string $provider): JsonResponse
    {
        $this->requireAdmin($request);
        $definition = $this->definition($provider);
        $record = IntegrationCredential::query()->firstOrNew(['provider' => $provider]);
        $values = Integrations::saved()[$provider] ?? [];
        $errors = [];
        foreach ($definition['fields'] as $field) {
            $input = $request->input($field['key']);
            if ($input !== null && ! is_string($input)) {
                $errors[$field['key']] = 'Enter text.';

                continue;
            }
            $input = trim((string) $input);
            if ($input === '') {
                // A blank secret keeps the saved one; a blank plain value is cleared.
                if (! $field['secret']) {
                    unset($values[$field['key']]);
                }

                continue;
            }
            if (mb_strlen($input) > 500) {
                $errors[$field['key']] = 'That is too long.';
            } elseif (isset($field['options']) && ! array_key_exists($input, $field['options'])) {
                $errors[$field['key']] = 'Choose one of the options.';
            } elseif (isset($field['rule']) && ! preg_match($field['rule'], $input)) {
                $errors[$field['key']] = $field['message'] ?? 'Check this value.';
            } elseif (($normalized = Integrations::normalize($provider, $field['key'], $input)) === null) {
                $errors[$field['key']] = 'Enter a full phone number, such as +1 813 555 0100.';
            } else {
                $values[$field['key']] = $normalized;
            }
        }
        foreach ($definition['fields'] as $field) {
            if ($field['required'] && ! isset($values[$field['key']]) && ! isset($errors[$field['key']])) {
                $errors[$field['key']] = 'Enter the '.mb_strtolower($field['label']).'.';
            }
        }
        if ($errors === [] && ($mismatch = Integrations::mismatch($provider, $values)) !== null) {
            $errors[$mismatch[0]] = $mismatch[1];
        }
        if ($provider === 'plaid' && ! isset($errors['client_id']) && $this->banksConnected()
            && (($values['client_id'] ?? '') !== (string) Integrations::value('services.plaid.client_id') || ($values['environment'] ?? 'production') !== (string) Integrations::value('services.plaid.environment'))) {
            $errors['client_id'] = 'Banks are connected with the current Plaid account. Disconnect them on Bank feeds before changing it.';
        }
        // Checked last, so a wrong password never reaches the outside service, and every other mistake shows with it.
        if (($wrong = $this->passwordError($request)) !== null) {
            $errors['current_password'] = $wrong;
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $check = Integrations::testWith($provider, $values);
        if (! $check['ok'] && $check['refused']) {
            throw ValidationException::withMessages(['keys' => $check['message'].' Nothing was saved.']);
        }

        $record->forceFill(['values' => $values, 'updated_by' => $request->user()->id])->save();
        Integrations::forget();
        Integrations::clearCheck($provider);
        Integrations::recordCheck($provider, $check, mayAlert: false);
        Log::info('Integration keys saved', ['provider' => $provider, 'by' => $request->user()->id, 'fields' => array_keys($values)]);

        return response()->json(['data' => Integrations::present($provider, $record->fresh('editor')), 'check' => ['message' => Phrases::error($check['message'])] + $check]);
    }

    public function test(Request $request, string $provider): JsonResponse
    {
        $this->requireAdmin($request);
        $this->definition($provider);
        $record = IntegrationCredential::query()->with('editor:id,name')->where('provider', $provider)->first();
        $present = Integrations::present($provider, $record);
        if ($present['status'] !== 'connected') {
            return response()->json(['data' => ['ok' => false, 'message' => Phrases::error('Fill in every required key first.')]]);
        }

        $result = Integrations::test($provider);
        Integrations::recordCheck($provider, $result, mayAlert: false);

        return response()->json(['data' => ['message' => Phrases::error($result['message'])] + $result]);
    }

    public function destroy(Request $request, string $provider): Response
    {
        $this->requireAdmin($request);
        $this->definition($provider);
        $request->validate(['confirmation' => ['required', 'in:DELETE']], ['confirmation.in' => 'Type DELETE to confirm.']);
        if (($wrong = $this->passwordError($request)) !== null) {
            throw ValidationException::withMessages(['current_password' => $wrong]);
        }
        if ($provider === 'plaid' && $this->banksConnected()) {
            // Without the keys the connections couldn't be ended, and Plaid would keep charging for them.
            throw ValidationException::withMessages(['confirmation' => 'Disconnect each bank on Bank feeds first, so Plaid stops charging for it.']);
        }
        IntegrationCredential::query()->where('provider', $provider)->delete();
        Integrations::clearCheck($provider);
        Log::info('Integration keys removed', ['provider' => $provider, 'by' => $request->user()->id]);
        Integrations::forget();

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function definition(string $provider): array
    {
        $catalog = Integrations::catalog();
        abort_unless(isset($catalog[$provider]), 404);

        return $catalog[$provider];
    }

    /**
     * Keys open the business's phone, payments and ad accounts, so saving or removing them asks for the admin's
     * own password again: a session left open on a shared computer isn't enough.
     */
    private function passwordError(Request $request): ?string
    {
        $password = $request->input('current_password');
        if (! is_string($password) || $password === '' || strlen($password) > 255) {
            return 'Enter your CRM password to confirm.';
        }
        $user = $request->user();
        if (Hash::check($password, (string) $user->password)
            || ($user->legacy_password_hash !== null && LegacyPassword::verify($password, $user->legacy_password_hash))) {
            return null;
        }
        Log::notice('Integration change refused: wrong password', ['by' => $user->id]);

        return 'That password is incorrect.';
    }

    private function banksConnected(): bool
    {
        return BankConnection::query()->exists();
    }

    private function requireAdmin(Request $request): void
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);
    }
}
