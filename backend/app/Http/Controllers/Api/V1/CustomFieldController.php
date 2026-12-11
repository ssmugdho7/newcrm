<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CustomField;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Administrators add, rename, reorder and hide custom fields. Hiding keeps the values. */
class CustomFieldController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('manage-crm');
        $fields = CustomField::query()->withCount('values')->orderBy('position')->orderBy('id')->get();

        return response()->json([
            'data' => $fields->map(fn (CustomField $field): array => $this->present($field)),
            'meta' => ['records' => CustomField::RECORDS, 'portal_records' => CustomField::PORTAL_RECORDS],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate([
            'record_type' => ['required', Rule::in(array_keys(CustomField::RECORDS))],
            'type' => ['required', Rule::in(CustomField::TYPES)],
            ...$this->rules(),
        ]);
        $field = new CustomField(['position' => (int) CustomField::where('record_type', $input['record_type'])->max('position') + 1, ...$input]);
        $this->check($field)->save();

        return response()->json(['data' => $this->present($field->loadCount('values'))], 201);
    }

    /** The record type and the kind of field stay as they are: stored values depend on them. */
    public function update(Request $request, int $field): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = CustomField::findOrFail($field);
        $record->fill($request->validate($this->rules()));
        $this->check($record)->save();

        return response()->json(['data' => $this->present($record->loadCount('values'))]);
    }

    private function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:150'],
            'options' => ['nullable', 'array', 'max:100'],
            'options.*' => ['required', 'string', 'max:150', 'distinct', 'not_regex:/[\r\n]/'],
            'position' => ['sometimes', 'integer', 'between:0,9999'],
            'customer_visible' => ['sometimes', 'boolean'],
            'sensitive' => ['sometimes', 'boolean'],
            'hidden' => ['sometimes', 'boolean'],
        ];
    }

    private function check(CustomField $field): CustomField
    {
        $choices = in_array($field->type, CustomField::CHOICES, true);
        if ($choices && blank($field->options)) {
            throw ValidationException::withMessages(['options' => 'Add at least one choice.']);
        }
        if (! $choices) {
            $field->options = null;
        }
        if ($field->customer_visible && ! in_array($field->record_type, CustomField::PORTAL_RECORDS, true)) {
            throw ValidationException::withMessages(['customer_visible' => 'This kind of record has no page in the customer portal.']);
        }
        if ($field->customer_visible && $field->sensitive) {
            throw ValidationException::withMessages(['customer_visible' => 'A sensitive field can\'t be shown to customers.']);
        }

        return $field;
    }

    /** @return array<string, mixed> */
    private function present(CustomField $field): array
    {
        return [
            'id' => $field->id, 'record_type' => $field->record_type, 'name' => $field->name, 'type' => $field->type,
            'options' => $field->options ?? [], 'position' => $field->position, 'customer_visible' => $field->customer_visible ?? false,
            'sensitive' => $field->sensitive ?? false, 'hidden' => $field->hidden ?? false, 'values_count' => $field->values_count,
        ];
    }
}
