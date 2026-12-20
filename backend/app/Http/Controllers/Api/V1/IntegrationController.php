<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\IntegrationCredential;
use App\Support\Integrations\Integrations;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/** Keys for outside services, typed in on the Add-ons page. Administrators only; secrets are write-only. */
class IntegrationController extends Controller
{
    public function googleSignIn(): JsonResponse
    {
        return response()->json(['data' => ['client_id' => GoogleSignInController::configured() ? (string) Integrations::value('services.google.client_id') : null]]);
    }

    public function index(Request $request): JsonResponse
    {
        $this->requireAdmin($request);
        $saved = IntegrationCredential::query()->with('editor:id,name')->get()->keyBy('provider');

        return response()->json(['data' => collect(array_keys(Integrations::catalog()))
            ->map(fn (string $provider) => Integrations::present($provider, $saved->get($provider)))->values()->all()]);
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
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $check = null;
        if ($provider !== 'google_signin') {
            $check = Integrations::testWith($provider, $values);
            if (! $check['ok'] && $check['refused']) {
                throw ValidationException::withMessages(['keys' => $check['message'].' Nothing was saved.']);
            }
        }

        $record->forceFill(['values' => $values, 'updated_by' => $request->user()->id])->save();
        Integrations::forget();
        Log::info('Integration keys saved', ['provider' => $provider, 'by' => $request->user()->id, 'fields' => array_keys($values)]);

        return response()->json(['data' => Integrations::present($provider, $record->fresh('editor')), 'check' => $check]);
    }

    public function test(Request $request, string $provider): JsonResponse
    {
        $this->requireAdmin($request);
        $this->definition($provider);
        $record = IntegrationCredential::query()->with('editor:id,name')->where('provider', $provider)->first();
        $present = Integrations::present($provider, $record);
        if ($present['status'] !== 'connected') {
            return response()->json(['data' => ['ok' => false, 'message' => 'Fill in every required key first.']]);
        }

        return response()->json(['data' => Integrations::test($provider)]);
    }

    public function destroy(Request $request, string $provider): Response
    {
        $this->requireAdmin($request);
        $this->definition($provider);
        $request->validate(['confirmation' => ['required', 'in:DELETE']], ['confirmation.in' => 'Type DELETE to confirm.']);
        IntegrationCredential::query()->where('provider', $provider)->delete();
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

    private function requireAdmin(Request $request): void
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);
    }
}
