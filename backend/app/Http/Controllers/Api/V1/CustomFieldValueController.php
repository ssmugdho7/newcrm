<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\CustomField;
use App\Models\CustomFieldReveal;
use App\Models\CustomFieldValue;
use App\Support\CustomFieldRecord;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** What is filled in on one record. Access follows the record itself (see CustomFieldRecord). */
class CustomFieldValueController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        if ($request->filled('record_type') && ! $request->has('record_id')) {
            // The empty fields of a contract or proposal that is still being written.
            $type = $request->validate(['record_type' => ['required', Rule::in(Agreement::KINDS)]])['record_type'];
            Gate::authorize(Permissions::SALES_MANAGE);

            return $this->respond($type, CustomFieldRecord::unsaved());
        }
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
            CustomFieldRecord::save($request->user(), $type, $record, $input);
            if (in_array($type, Agreement::KINDS, true)) {
                // The customer reads the new value at once, where the text of a sent one uses the field.
                $agreement = Agreement::query()->lockForUpdate()->findOrFail($record->id);
                if ($agreement->status === 'sent') {
                    AgreementController::refill($agreement);
                    $agreement->save();
                }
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
        return CustomFieldRecord::fields($type);
    }

    /** @return Collection<int, string> field id => value */
    private function values(Collection $fields, int $record): Collection
    {
        return CustomFieldValue::query()->whereIn('custom_field_id', $fields->pluck('id'))->where('record_id', $record)->get()->pluck('value', 'custom_field_id');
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
                'editable' => $record->editable && ! $record->locks($field),
            ])->values(),
            'meta' => ['editable' => $record->editable],
        ]);
    }
}
