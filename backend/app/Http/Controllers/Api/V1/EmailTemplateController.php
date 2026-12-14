<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\EmailTemplate;
use App\Support\EmailTemplates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/** Administrators change the wording of customer emails, preview it with sample values, and reset it. */
class EmailTemplateController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('manage-crm');
        $saved = EmailTemplate::query()->pluck('updated_at', 'key');

        return response()->json(['data' => collect(EmailTemplates::all())->map(fn (array $template, string $key): array => [
            'key' => $key, 'label' => $template['label'], 'group' => $template['group'], 'description' => $template['description'],
            'customized' => $saved->has($key), 'updated_at' => $saved->get($key)?->toISOString(),
            'locales' => array_values(array_filter(EmailTemplates::LOCALES, fn (string $locale): bool => EmailTemplates::hasLocale($key, $locale))),
            'customized_es' => $saved->has(EmailTemplates::storageKey($key, 'es')),
        ])->values()]);
    }

    public function show(Request $request, string $key): JsonResponse
    {
        Gate::authorize('manage-crm');

        return response()->json(['data' => $this->payload($this->template($key), $this->locale($request, $key))]);
    }

    public function update(Request $request, string $key): JsonResponse
    {
        Gate::authorize('manage-crm');
        $this->template($key);
        $locale = $this->locale($request, $key);
        $input = $this->validated($request, $key);
        $record = EmailTemplate::query()->firstOrNew(['key' => EmailTemplates::storageKey($key, $locale)]);
        $record->forceFill(['subject' => $input['subject'], 'body' => $input['body'], 'updated_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->payload($key, $locale)]);
    }

    public function destroy(Request $request, string $key): Response
    {
        Gate::authorize('manage-crm');
        $this->template($key);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to go back to the default wording.']);
        }
        EmailTemplate::query()->where('key', EmailTemplates::storageKey($key, $this->locale($request, $key)))->delete();

        return response()->noContent();
    }

    /** The email as a customer would get it, with sample values, for the wording being edited. */
    public function preview(Request $request, string $key): JsonResponse
    {
        Gate::authorize('manage-crm');
        $template = EmailTemplates::all()[$this->template($key)];
        $locale = $this->locale($request, $key);
        $input = $this->validated($request, $key);

        return response()->json(['data' => EmailTemplates::render($key, $template['sample'], $input['subject'], $input['body'], $locale)
            + ['has_button' => ! in_array($key, ['booking.declined'], true)]]);
    }

    /** English unless "es" is asked for and the email has a Spanish version. */
    private function locale(Request $request, string $key): string
    {
        $locale = (string) $request->input('locale', 'en');
        if (! in_array($locale, EmailTemplates::LOCALES, true) || ! EmailTemplates::hasLocale($key, $locale)) {
            throw ValidationException::withMessages(['locale' => 'This email is only sent in English.']);
        }

        return $locale;
    }

    private function template(string $key): string
    {
        abort_unless(array_key_exists($key, EmailTemplates::all()), 404);

        return $key;
    }

    /** @return array{subject: string, body: string} */
    private function validated(Request $request, string $key): array
    {
        $input = $request->validate([
            'subject' => ['required', 'string', 'max:200', 'not_regex:/[\r\n]/'],
            'body' => ['required', 'string', 'max:5000'],
        ], ['subject.not_regex' => 'Keep the subject on one line.']);
        $errors = [];
        foreach (['subject', 'body'] as $field) {
            if ($unknown = EmailTemplates::unknownFields($key, $input[$field])) {
                $errors[$field] = 'This email has no '.implode(', ', array_map(fn (string $name) => '{'.$name.'}', $unknown)).'. Use the fields listed below the text.';
            }
        }
        if (str_contains($input['subject'], '{button}')) {
            $errors['subject'] = 'The {button} goes in the body, not the subject.';
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return ['subject' => trim($input['subject']), 'body' => trim(str_replace("\r\n", "\n", $input['body']))];
    }

    private function payload(string $key, string $locale = 'en'): array
    {
        $template = EmailTemplates::all()[$key];
        $default = EmailTemplates::defaultWording($key, $locale);

        return ['key' => $key, 'label' => $template['label'], 'group' => $template['group'], 'description' => $template['description'], 'locale' => $locale,
            'locales' => array_values(array_filter(EmailTemplates::LOCALES, fn (string $code): bool => EmailTemplates::hasLocale($key, $code)))]
            + EmailTemplates::current($key, $locale)
            + ['default_subject' => $default['subject'], 'default_body' => $default['body'],
                'fields' => collect($template['fields'])->map(fn (string $description, string $name) => ['name' => $name, 'description' => $description])->values()];
    }
}
