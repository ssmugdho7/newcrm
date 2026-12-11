<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CustomField;
use App\Models\CustomFieldReveal;
use App\Models\CustomFieldValue;
use App\Support\CustomFieldRecord;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** What is filled in on one record. Access follows the record itself (see CustomFieldRecord). */
class CustomFieldValueController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        [$type, $id] = $this->target($request);

        return $this->respond($type, CustomFieldRecord::forStaff($request->user(), $type, $id));
    }

    /** Saves only the fields sent, so two people editing different fields don't undo each other. */
    public function update(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        [$type, $id] = $this->target($request);
        $input = $request->validate(['values' => ['required', 'array', 'max:200']])['values'];
        $record = CustomFieldRecord::forStaff($request->user(), $type, $id);
        abort_unless($record->editable, 403);

        DB::transaction(function () use ($request, $type, $record, $input): void {
            $fields = $this->fields($type)->keyBy('id');
            $stored = CustomFieldValue::query()->whereIn('custom_field_id', $fields->keys())->where('record_id', $record->id)
                ->lockForUpdate()->get()->keyBy('custom_field_id');
            $errors = [];
            foreach ($input as $key => $given) {
                $field = $fields->get((int) $key);
                if ($field === null) {
                    $errors["values.{$key}"] = 'That field is no longer used. Refresh the page.';

                    continue;
                }
                $current = $stored->get($field->id)?->value;
                [$text, $error] = $field->clean($given, $current);
                if ($error === null && $text !== $current && $this->locked($field, $record)) {
                    $error = "{$field->name} is shown to the customer, and they already have this. It can't change now.";
                }
                if ($error !== null) {
                    $errors["values.{$key}"] = $error;
                } elseif ($text === null) {
                    $stored->get($field->id)?->delete();
                } elseif ($text !== $current) {
                    CustomFieldValue::updateOrCreate(['custom_field_id' => $field->id, 'record_id' => $record->id],
                        ['value' => $text, 'updated_by' => $request->user()->id]);
                }
            }
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }
        }, 3);

        return $this->respond($type, $record);
    }

    /** Returns one sensitive value and records who looked. */
    public function reveal(Request $request, int $field): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $definition = CustomField::query()->where('hidden', false)->findOrFail($field);
        $id = (int) $request->validate(['record_id' => ['required', 'integer', 'min:1']])['record_id'];
        $record = CustomFieldRecord::forStaff($request->user(), $definition->record_type, $id);
        $value = CustomFieldValue::query()->where('custom_field_id', $definition->id)->where('record_id', $record->id)->firstOrFail();
        CustomFieldReveal::create(['custom_field_id' => $definition->id, 'record_id' => $record->id, 'viewer_id' => $request->user()->id]);

        return response()->json(['data' => ['id' => $definition->id, 'value' => $value->value]]);
    }

    /** Filled-in fields marked for customers, on a record this customer can open in the portal. */
    public function portal(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === UserRole::Customer, 403);
        $input = $request->validate(['record_type' => ['required', Rule::in(CustomField::PORTAL_RECORDS)], 'record_id' => ['required', 'integer', 'min:1']]);
        $id = CustomFieldRecord::forCustomer($request->user(), $input['record_type'], (int) $input['record_id']);
        $fields = $this->fields($input['record_type'])->where('customer_visible', true)->where('sensitive', false);
        $values = $this->values($fields, $id);

        return response()->json(['data' => $fields->filter(fn (CustomField $field) => $values->has($field->id))
            ->map(fn (CustomField $field): array => ['id' => $field->id, 'name' => $field->name, 'type' => $field->type, 'value' => $values[$field->id]])->values()]);
    }

    /** @return array{0: string, 1: int} */
    private function target(Request $request): array
    {
        $input = $request->validate(['record_type' => ['required', Rule::in(array_keys(CustomField::RECORDS))], 'record_id' => ['required', 'integer', 'min:1']]);

        return [$input['record_type'], (int) $input['record_id']];
    }

    /** @return Collection<int, CustomField> */
    private function fields(string $type): Collection
    {
        return CustomField::query()->where('record_type', $type)->where('hidden', false)->orderBy('position')->orderBy('id')->get();
    }

    /** @return Collection<int, string> field id => value */
    private function values(Collection $fields, int $record): Collection
    {
        return CustomFieldValue::query()->whereIn('custom_field_id', $fields->pluck('id'))->where('record_id', $record)->get()->pluck('value', 'custom_field_id');
    }

    /** A signed contract or a sent invoice keeps showing the customer what it showed when they got it. */
    private function locked(CustomField $field, CustomFieldRecord $record): bool
    {
        return $record->issued && $field->customer_visible;
    }

    private function respond(string $type, CustomFieldRecord $record): JsonResponse
    {
        $fields = $this->fields($type);
        $values = $this->values($fields, $record->id);

        return response()->json([
            'data' => $fields->map(fn (CustomField $field): array => [
                'id' => $field->id, 'name' => $field->name, 'type' => $field->type, 'options' => $field->options ?? [],
                'customer_visible' => $field->customer_visible, 'sensitive' => $field->sensitive,
                'filled' => $values->has($field->id),
                'value' => $field->sensitive ? null : $values->get($field->id),
                'editable' => $record->editable && ! $this->locked($field, $record),
            ])->values(),
            'meta' => ['editable' => $record->editable],
        ]);
    }
}
