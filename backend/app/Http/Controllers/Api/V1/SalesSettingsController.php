<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\DocumentNumberSequence;
use App\Models\SalesDocument;
use App\Models\TaxRate;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Tax rates and document numbering. Sales staff read them to fill in documents; administrators change them.
 */
class SalesSettingsController extends Controller
{
    public function show(): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);

        return response()->json(['data' => $this->settings()]);
    }

    public function updateNumbering(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate([
            'numbering' => ['required', 'array:'.implode(',', SalesDocument::KINDS)],
            'numbering.*' => ['required', 'array:prefix,next_number,padding,format'],
            'numbering.*.prefix' => ['present', 'nullable', 'string', 'max:20', 'regex:/^[A-Za-z0-9#\/._ -]*$/'],
            'numbering.*.next_number' => ['required', 'integer', 'between:1,999999999'],
            'numbering.*.padding' => ['required', 'integer', 'between:0,10'],
            'numbering.*.format' => ['required', 'string', Rule::in(DocumentNumberSequence::FORMATS)],
        ], ['numbering.*.prefix.regex' => 'Use letters, numbers, spaces and - _ . / # only.']);

        DB::transaction(function () use ($input): void {
            foreach ($input['numbering'] as $kind => $values) {
                DocumentNumberSequence::query()->updateOrCreate(['kind' => $kind], [
                    'prefix' => (string) ($values['prefix'] ?? ''),
                    'next_number' => (int) $values['next_number'],
                    'padding' => (int) $values['padding'],
                    'format' => $values['format'],
                ]);
            }
        });

        return response()->json(['data' => $this->settings()]);
    }

    public function storeTax(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $tax = TaxRate::query()->create($this->taxInput($request));

        return response()->json(['data' => $tax->present()], 201);
    }

    public function updateTax(Request $request, TaxRate $tax): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $this->taxInput($request, $tax) + $request->validate(['archived' => ['sometimes', 'boolean']]);
        $tax->fill($input);
        if (array_key_exists('archived', $input)) {
            $tax->archived_at = $input['archived'] ? ($tax->archived_at ?? now()) : null;
        }
        $tax->save();

        return response()->json(['data' => $tax->present()]);
    }

    /** @return array{name: string, rate_milli: int} */
    private function taxInput(Request $request, ?TaxRate $tax = null): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'rate_milli' => ['required', 'integer', 'between:0,100000'],
        ]);
        $name = trim($input['name']);
        $taken = TaxRate::query()->whereNull('archived_at')->where('name', $name)->where('rate_milli', $input['rate_milli'])
            ->when($tax, fn ($query) => $query->whereKeyNot($tax->id))->exists();
        abort_if($taken, 422, 'That tax already exists.');

        return ['name' => $name, 'rate_milli' => (int) $input['rate_milli']];
    }

    /** @return array{taxes: list<array<string, mixed>>, numbering: array<string, array<string, mixed>>} */
    private function settings(): array
    {
        $numbering = [];
        foreach (SalesDocument::KINDS as $kind) {
            $sequence = DocumentNumberSequence::query()->find($kind) ?? new DocumentNumberSequence(['kind' => $kind, 'prefix' => '', 'next_number' => 1, 'padding' => 6, 'format' => 'number']);
            $numbering[$kind] = [
                'prefix' => $sequence->prefix, 'next_number' => $sequence->next_number, 'padding' => $sequence->padding,
                'format' => $sequence->format, 'preview' => $sequence->preview(),
            ];
        }

        return [
            'taxes' => TaxRate::query()->orderByRaw('archived_at is not null')->orderBy('name')->orderBy('rate_milli')->get()->map->present()->all(),
            'numbering' => $numbering,
        ];
    }
}
