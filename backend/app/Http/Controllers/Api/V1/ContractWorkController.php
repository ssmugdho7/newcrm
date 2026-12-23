<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\AgreementMilestone;
use App\Models\SalesDocument;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * The work around a contract: its milestones, and the invoices and estimates that belong to it.
 * Reading needs sales.view and changes sales.manage. A contract this person may not open is not found.
 */
class ContractWorkController extends Controller
{
    /** Most invoices and estimates offered to link at once, newest first. */
    private const CHOICES = 100;

    public function milestones(int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return $this->listed($this->contract($agreement));
    }

    public function storeMilestone(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->rules());
        $record = $this->contract($agreement);
        abort_if($record->milestones()->count() >= 100, 409, 'A contract can have at most 100 milestones.');
        $record->milestones()->create($input + ['created_by' => $request->user()->id]);

        return $this->listed($record)->setStatusCode(201);
    }

    /** Changes a milestone, or only ticks it off ("done"). */
    public function updateMilestone(Request $request, int $agreement, int $milestone): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(array_map(fn (array $rules): array => ['sometimes', ...$rules], $this->rules()) + ['done' => ['sometimes', 'boolean']]);
        $record = $this->contract($agreement);
        DB::transaction(function () use ($request, $record, $milestone, $input): void {
            $item = $record->milestones()->lockForUpdate()->findOrFail($milestone);
            $item->fill(array_diff_key($input, ['done' => true]));
            if ($item->isDirty('due_on')) {
                // A new date is announced again when it comes.
                $item->due_alerted_at = null;
            }
            if (isset($input['done']) && $request->boolean('done') !== ($item->completed_at !== null)) {
                $item->forceFill($request->boolean('done') ? ['completed_at' => now(), 'completed_by' => $request->user()->id] : ['completed_at' => null, 'completed_by' => null]);
            }
            $item->save();
        });

        return $this->listed($record);
    }

    public function destroyMilestone(Request $request, int $agreement, int $milestone): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $this->contract($agreement)->milestones()->findOrFail($milestone)->delete();

        return response()->noContent();
    }

    /** The invoices and estimates of this contract, what they add up to, and the customer's others that could be linked. */
    public function documents(int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = $this->contract($agreement);
        $linked = SalesDocument::query()->where('agreement_id', $record->id)->latest('id')->get();
        // Drafts and withdrawn invoices aren't billed; a credit note takes its amount off.
        $live = $linked->where('status', 'published');
        $invoices = $live->where('kind', 'invoice');
        $invoiced = (int) $invoices->sum('total_cents') - (int) $live->where('kind', 'credit_note')->sum('total_cents');
        $others = $record->customer_account_id === null || ! Gate::allows(Permissions::SALES_MANAGE) ? collect()
            : SalesDocument::query()->where('customer_account_id', $record->customer_account_id)->whereNull('agreement_id')->where('status', '!=', 'void')->latest('id')->limit(self::CHOICES)->get();

        return response()->json(['data' => $linked->map($this->document(...))->values(), 'meta' => [
            'value_cents' => $record->value_cents,
            'invoiced_cents' => $invoiced,
            'paid_cents' => (int) $invoices->sum('paid_cents'),
            'left_cents' => max(0, $record->value_cents - $invoiced),
            'others' => $others->map($this->document(...))->values(),
        ]]);
    }

    /** Puts an invoice or estimate on this contract. "linked" false takes it off again. */
    public function linkDocument(Request $request, int $agreement, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $linked = $request->validate(['linked' => ['required', 'boolean']])['linked'];
        $record = $this->contract($agreement);
        $item = SalesDocument::query()->where('customer_account_id', $record->customer_account_id)->findOrFail($document);
        abort_if($item->agreement_id !== null && $item->agreement_id !== $record->id, 409, 'It already belongs to another contract.');
        // The link is a note for staff, so it changes nothing the customer sees and works on published ones too.
        $item->timestamps = false;
        $item->forceFill(['agreement_id' => $linked ? $record->id : null])->saveQuietly();

        return $this->documents($agreement);
    }

    /** Proposals have their own way to become an invoice, so this is for contracts only. */
    private function contract(int $id): Agreement
    {
        return Agreement::query()->where('kind', 'contract')->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function document(SalesDocument $document): array
    {
        return [
            'id' => $document->id, 'kind' => $document->kind, 'number' => $document->number(), 'title' => $document->title, 'status' => $document->status,
            'payment_status' => $document->paymentStatus(), 'total_cents' => $document->total_cents, 'paid_cents' => $document->paid_cents,
            'issue_date' => $document->issue_date?->toDateString(), 'due_date' => $document->due_date?->toDateString(),
        ];
    }

    private function listed(Agreement $record): JsonResponse
    {
        $milestones = $record->milestones()->with('finisher:id,name')->orderByRaw('due_on is null')->orderBy('due_on')->orderBy('id')->get();

        return response()->json(['data' => $milestones->map(fn (AgreementMilestone $item): array => $item->present())]);
    }

    /** @return array<string, list<mixed>> */
    private function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:180'],
            'due_on' => ['nullable', 'date_format:Y-m-d'],
            'amount_cents' => ['nullable', 'integer', 'between:0,100000000000'],
            'notes' => ['nullable', 'string', 'max:3000'],
        ];
    }
}
