<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CompanyProfile;
use App\Models\DocumentNumberSequence;
use App\Models\SalesDocument;
use App\Models\TaxRate;
use App\Support\PdfLayout;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Company details, tax rates and document numbering. Sales staff read them to fill in documents; administrators change them.
 */
class SalesSettingsController extends Controller
{
    public function show(): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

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

    /** The note and terms every new estimate, invoice or credit note starts with. */
    public function updateDefaults(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate([
            'defaults' => ['required', 'array:'.implode(',', SalesDocument::KINDS)],
            'defaults.*' => ['required', 'array:notes,terms'],
            'defaults.*.notes' => ['present', 'nullable', 'string', 'max:3000'],
            'defaults.*.terms' => ['present', 'nullable', 'string', 'max:20000'],
        ]);
        DB::transaction(function () use ($input): void {
            foreach ($input['defaults'] as $kind => $texts) {
                $sequence = DocumentNumberSequence::query()->lockForUpdate()->find($kind)
                    ?? new DocumentNumberSequence(['kind' => $kind, 'prefix' => ['estimate' => 'EST-', 'credit_note' => 'CN-'][$kind] ?? 'INV-']);
                $sequence->fill(['default_notes' => $texts['notes'], 'default_terms' => $texts['terms']])->save();
            }
        });

        return response()->json(['data' => $this->settings()]);
    }

    /** Paper, type size, heading colour, status, page numbers, footer and signing record placement for every PDF. */
    public function updatePdfLayout(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        PdfLayout::store($request->validate(PdfLayout::rules(), [
            'heading_color.regex' => 'Pick a colour like #245BA0, or leave it empty for the brand colour.',
            'footer.max' => 'Keep the footer to 300 characters.',
        ]));

        return response()->json(['data' => $this->settings()]);
    }

    /** Business details and logo for PDFs. Multipart, so a logo can come with the fields. */
    public function updateCompany(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate([
            'name' => ['present', 'nullable', 'string', 'max:150'],
            'address' => ['present', 'nullable', 'string', 'max:1000'],
            'phone' => ['present', 'nullable', 'string', 'max:60'],
            'email' => ['present', 'nullable', 'email', 'max:255'],
            'website' => ['present', 'nullable', 'string', 'max:255', 'regex:/^(https?:\/\/)?[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/\S*)?$/'],
            'tax_id' => ['present', 'nullable', 'string', 'max:60'],
            'logo' => ['nullable', 'file', 'mimetypes:'.implode(',', CompanyProfile::LOGO_TYPES), 'max:'.CompanyProfile::LOGO_MAX_KB, 'dimensions:max_width=4000,max_height=4000'],
            'remove_logo' => ['sometimes', 'boolean'],
        ], ['website.regex' => 'Enter a web address like smartchoice.com.', 'logo.max' => 'Choose a logo up to 300 KB.', 'logo.mimetypes' => 'Choose a PNG or JPEG logo.']);

        $profile = CompanyProfile::query()->find(CompanyProfile::SINGLETON_ID) ?? (new CompanyProfile)->forceFill(['id' => CompanyProfile::SINGLETON_ID]);
        $profile->fill(array_map(fn ($value) => is_string($value) && trim($value) !== '' ? trim($value) : null, collect($input)->only($profile->getFillable())->all()));
        if ($request->file('logo')) {
            $profile->logo_mime = $request->file('logo')->getMimeType();
            $profile->logo_data = base64_encode((string) file_get_contents($request->file('logo')->getRealPath()));
        } elseif ($request->boolean('remove_logo')) {
            $profile->logo_mime = null;
            $profile->logo_data = null;
        }
        $profile->save();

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

    /** @return array{company: array<string, mixed>, pdf_layout: array<string, mixed>, taxes: list<array<string, mixed>>, numbering: array<string, array<string, mixed>>} */
    private function settings(): array
    {
        $numbering = $defaults = [];
        foreach (SalesDocument::KINDS as $kind) {
            $sequence = DocumentNumberSequence::query()->find($kind) ?? new DocumentNumberSequence(['kind' => $kind, 'prefix' => '', 'next_number' => 1, 'padding' => 6, 'format' => 'number']);
            $numbering[$kind] = [
                'prefix' => $sequence->prefix, 'next_number' => $sequence->next_number, 'padding' => $sequence->padding,
                'format' => $sequence->format, 'preview' => $sequence->preview(),
            ];
            $defaults[$kind] = ['notes' => $sequence->default_notes, 'terms' => $sequence->default_terms];
        }

        return [
            'company' => CompanyProfile::current()->present(),
            'pdf_layout' => PdfLayout::current()->values,
            'taxes' => TaxRate::query()->orderByRaw('archived_at is not null')->orderBy('name')->orderBy('rate_milli')->get()->map->present()->all(),
            'numbering' => $numbering,
            'defaults' => $defaults,
        ];
    }
}
