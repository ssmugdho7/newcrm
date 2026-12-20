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
        return response()->json(['data' => ['client_id' => GoogleSignInController::configured() ? (string) config('services.google.client_id') : null]]);
    }

    public function index(Request $request): JsonResponse
    {
        $this->requireAdmin($request);
        $saved = IntegrationCredential::query()->with('editor:id,name')->get()->keyBy('provider');

        return response()->json(['data' => collect(array_keys(Integrations::catalog()))
            ->map(fn (string $provider) => Integrations::present($provider, $saved->get($provider)))->values()->all()]);
    }

    public function update(Request $request, string $provider): JsonResponse
    {
        $this->requireAdmin($request);
        $definition = $this->definition($provider);
        $record = IntegrationCredential::query()->firstOrNew(['provider' => $provider]);
        $values = $record->values ?? [];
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

                continue;
            }
            if (isset($field['options']) && ! array_key_exists($input, $field['options'])) {
                $errors[$field['key']] = 'Choose one of the options.';

                continue;
            }
            if (isset($field['rule']) && ! preg_match($field['rule'], $input)) {
                $errors[$field['key']] = $field['message'] ?? 'Check this value.';

                continue;
            }
            $normalized = Integrations::normalize($provider, $field['key'], $input);
            if ($normalized === null) {
                $errors[$field['key']] = 'Enter a full phone number, such as +1 813 555 0100.';

                continue;
            }
            $values[$field['key']] = $normalized;
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
        foreach ($definition['fields'] as $field) {
            $fromServer = Integrations::serverHas($field['config']);
            if ($field['required'] && ! isset($values[$field['key']]) && ! $fromServer) {
                $errors[$field['key']] = 'Enter the '.mb_strtolower($field['label']).'.';
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        if ($values === []) {
            $record->exists && $record->delete();
        } else {
            $record->forceFill(['values' => $values, 'updated_by' => $request->user()->id])->save();
        }
        Log::info('Integration keys saved', ['provider' => $provider, 'by' => $request->user()->id, 'fields' => array_keys($values)]);
        Integrations::apply();

        return response()->json(['data' => Integrations::present($provider, $record->exists ? $record->fresh('editor') : null)]);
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
        Integrations::apply();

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
