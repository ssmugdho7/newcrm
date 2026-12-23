<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\SalesDocumentResource;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\RecordActivity;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\CustomerMail;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use App\Support\SalesPdf;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SalesDocumentController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return $this->listing($request, $this->summaryQuery(), SalesDocument::STATUSES);
    }

    public function show(int $document): SalesDocumentResource
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return new SalesDocumentResource($this->detailQuery()->findOrFail($document));
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->draftRules() + [
            'customer_account_id' => ['required', 'integer', 'exists:customer_accounts,id'],
            'kind' => ['required', 'string', Rule::in(SalesDocument::KINDS)],
            'agreement_id' => ['nullable', 'integer', 'min:1'],
        ]);
        $contract = $input['agreement_id'] ?? null;
        if ($contract !== null && ! Agreement::query()->whereKey($contract)->where('kind', 'contract')->where('customer_account_id', $input['customer_account_id'])->exists()) {
            throw ValidationException::withMessages(['agreement_id' => 'Choose a contract of this customer.']);
        }
        $document = new SalesDocument;
        $document->forceFill($this->draftValues($input, $input['kind']) + [
            'customer_account_id' => $input['customer_account_id'],
            'created_by' => $request->user()->id,
            'agreement_id' => $contract,
            'kind' => $input['kind'],
            'status' => 'draft',
            'revision' => 1,
        ])->save();
        RecordActivity::document($document, 'created', 'Created the '.RecordActivity::kindLabel($document->kind).' as a draft');

        return (new SalesDocumentResource($document))->response()->setStatusCode(201);
    }

    public function update(Request $request, int $document): SalesDocumentResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->draftRules() + ['revision' => ['required', 'integer', 'min:1']]);
        $updated = DB::transaction(function () use ($document, $input): SalesDocument {
            $record = $this->lockRevision($document, (int) $input['revision']);
            abort_unless($record->status === 'draft', 409, 'Only a draft can be edited.');
            $record->forceFill($this->draftValues($input, $record->kind) + ['revision' => $record->revision + 1])->save();

            return $record;
        }, 3);

        return new SalesDocumentResource($updated);
    }

    public function transition(Request $request, int $document): SalesDocumentResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'action' => ['required', 'string', Rule::in(['publish', 'void'])],
            'notify' => ['sometimes', 'boolean'],
        ]);
        $updated = DB::transaction(function () use ($document, $input): SalesDocument {
            $record = $this->lockRevision($document, (int) $input['revision']);
            $publish = $input['action'] === 'publish';
            abort_unless($record->status === ($publish ? 'draft' : 'published'), 409, 'This document cannot make that status change.');
            abort_if(! $publish && $record->paid_cents > 0, 409, 'Remove the payments on this invoice before voiding it.');
            $values = [
                'status' => $publish ? 'published' : 'void',
                $publish ? 'published_at' : 'voided_at' => now(),
                'revision' => $record->revision + 1,
            ];
            if ($publish) {
                $issued = $record->issue_date ?? BusinessDay::today();
                $values['issue_date'] = $issued;
                $values['next_recurs_on'] = $record->advanceRecurrence($issued);
            } else {
                $values['next_recurs_on'] = null;
            }
            $record->forceFill($values)->save();
            RecordActivity::document($record, $publish ? 'published' : 'voided', ($publish ? 'Published the ' : 'Voided the ').RecordActivity::kindLabel($record->kind));

            return $record;
        }, 3);

        if ($input['action'] === 'publish' && ($input['notify'] ?? false)) {
            CustomerMail::sendDocument($updated);
        }
        if ($input['action'] === 'publish') {
            TelegramAlerts::invoice($updated);
        }

        return new SalesDocumentResource($updated);
    }

    /** Emails a published estimate or invoice to the account's contacts who may see it. */
    public function send(int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = SalesDocument::query()->findOrFail($document);
        abort_unless($record->status === 'published', 409, 'Publish the document before emailing it.');
        $sent = CustomerMail::sendDocument($record);
        abort_if($sent === 0, 409, 'No contact on this account can receive it. Check their portal access and rights.');

        return response()->json(['data' => ['sent' => $sent]]);
    }

    public function destroy(Request $request, int $document): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to move this draft to Trash.']);
        }
        DB::transaction(function () use ($request, $document, $input): void {
            $record = $this->lockRevision($document, (int) $input['revision']);
            abort_unless($record->status === 'draft', 409, 'Only drafts can move to Trash.');
            $record->forceFill(['revision' => $record->revision + 1]);
            $record->moveToTrash($request->user());
            RecordActivity::document($record, 'trashed', 'Moved the draft to Trash');
        }, 3);

        return response()->noContent();
    }

    /** Create a draft invoice from a published estimate. */
    public function convert(Request $request, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $invoice = DB::transaction(function () use ($request, $document): SalesDocument {
            $estimate = SalesDocument::query()->lockForUpdate()->findOrFail($document);
            abort_unless($estimate->kind === 'estimate' && $estimate->status === 'published', 409, 'Only a published estimate can become an invoice.');
            abort_if($estimate->convertedInvoice()->withTrashed()->exists(), 409, 'This estimate already has an invoice.');

            $invoice = $estimate->copyAsDraft('invoice', $request->user()->id, BusinessDay::today());
            RecordActivity::document($estimate, 'converted', 'Made invoice '.$invoice->number().' from this estimate');
            RecordActivity::document($invoice, 'created', 'Created this invoice from estimate '.$estimate->number());

            return $invoice;
        }, 3);

        return (new SalesDocumentResource($invoice))->response()->setStatusCode(201);
    }

    /** Stop a published invoice from creating further recurring drafts. */
    public function stopRecurring(Request $request, int $document): SalesDocumentResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        $updated = DB::transaction(function () use ($document, $input): SalesDocument {
            $record = $this->lockRevision($document, (int) $input['revision']);
            abort_unless($record->recurrence !== null, 409, 'This invoice does not repeat.');
            $record->forceFill(['recurrence' => null, 'next_recurs_on' => null, 'recurrence_ends_on' => null, 'revision' => $record->revision + 1])->save();
            RecordActivity::document($record, 'recurring.stopped', 'Stopped the invoice from repeating');

            return $record;
        }, 3);

        return new SalesDocumentResource($this->detailQuery()->findOrFail($updated->id));
    }

    /**
     * The sign-in free document page behind links in customer emails, including links sent by the
     * legacy CRM (/invoice/{id}/{hash}). Only published or void documents, only with the right hash.
     */
    public function publicShow(string $kind, int $document, string $hash): SalesDocumentResource
    {
        abort_unless(in_array($kind, SalesDocument::KINDS, true), 404);
        $record = $this->detailQuery()->where('kind', $kind)->whereIn('status', ['published', 'void'])->find($document);
        abort_unless($record !== null && is_string($record->public_hash) && hash_equals($record->public_hash, $hash), 404);

        return new SalesDocumentResource($record);
    }

    /** Staff download of any document, drafts included (marked by status). */
    /** Staff get the customer's language (like the old CRM), or the one they ask for with ?locale=en|es. */
    public function pdf(Request $request, int $document): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $locale = $request->query('locale');
        $record = $this->detailQuery()->findOrFail($document);

        return $this->pdfResponse($record, in_array($locale, ['en', 'es'], true) ? $locale : null);
    }

    public function portalPdf(Request $request, int $document): Response
    {
        return $this->pdfResponse($this->customerScope($this->detailQuery(), $request->user())->findOrFail($document), $request->user()->preferredLocale());
    }

    public function publicPdf(string $kind, int $document, string $hash): Response
    {
        abort_unless(in_array($kind, SalesDocument::KINDS, true), 404);
        $record = $this->detailQuery()->where('kind', $kind)->whereIn('status', ['published', 'void'])->find($document);
        abort_unless($record !== null && is_string($record->public_hash) && hash_equals($record->public_hash, $hash), 404);

        return $this->pdfResponse($record);
    }

    private function pdfResponse(SalesDocument $document, ?string $locale = null): Response
    {
        return response(SalesPdf::render($document, $locale ?? CustomerAccount::languageOf($document->customer_account_id)), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.SalesPdf::filename($document).'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function portalIndex(Request $request): AnonymousResourceCollection
    {
        return $this->listing($request, $this->customerScope($this->summaryQuery(), $request->user()), ['published', 'void']);
    }

    public function portalShow(Request $request, int $document): SalesDocumentResource
    {
        return new SalesDocumentResource($this->customerScope($this->detailQuery(), $request->user())->findOrFail($document));
    }

    private function customerScope(Builder $query, User $user): Builder
    {
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);
        // Each contact sees only the document kinds their own portal rights cover.
        $kinds = array_keys(array_filter(PortalPermissions::DOCUMENT_KINDS, fn (string $right): bool => $user->hasPortalPermission($right)));
        abort_if($kinds === [], 403, 'Your portal access does not include invoices or estimates.');

        return $query->where('customer_account_id', $user->customer_account_id)->whereIn('kind', $kinds)->whereIn('status', ['published', 'void']);
    }

    private function summaryQuery(): Builder
    {
        return SalesDocument::query()->select([
            'id', 'number', 'kind', 'status', 'title', 'subtotal_cents', 'discount_cents', 'discount_percent_bp', 'tax_basis_points', 'tax_cents', 'total_cents', 'paid_cents',
            'customer_account_id', 'revision', 'issue_date', 'due_date', 'recurrence', 'next_recurs_on', 'published_at', 'voided_at',
        ])->with('customerAccount:id,name');
    }

    private function detailQuery(): Builder
    {
        return SalesDocument::with([
            'customerAccount:id,name',
            'source:id,kind',
            'convertedInvoice:id,kind,source_document_id',
            'payments.recorder:id,name',
            'applications.document:id,kind,number',
            'agreement:id,kind,number,title',
        ]);
    }

    private function listing(Request $request, Builder $query, array $statuses): AnonymousResourceCollection
    {
        $input = $request->validate([
            'kind' => ['nullable', 'string', Rule::in(SalesDocument::KINDS)],
            'status' => ['nullable', 'string', Rule::in($statuses)],
            'payment' => ['nullable', 'string', Rule::in(['due', 'overdue', 'paid'])],
            'q' => ['nullable', 'string', 'max:100'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'tag' => ['nullable', 'string', 'max:40'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        RecordTag::filter($query, $request->user(), $input['tag'] ?? null, 'estimate');
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        foreach (['kind', 'status'] as $filter) {
            if (isset($input[$filter])) {
                $query->where($filter, $input[$filter]);
            }
        }
        match ($input['payment'] ?? null) {
            'due' => $query->receivable(),
            'overdue' => $query->receivable()->where('due_date', '<', BusinessDay::date()),
            'paid' => $query->where('kind', 'invoice')->where('status', 'published')->whereColumn('paid_cents', '>=', 'total_cents'),
            default => null,
        };
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $number = preg_match('/^(?:INV|EST|CN)?-?0*(\d{1,15})$/i', trim($input['q']), $match) ? (int) $match[1] : null;
            $query->where(fn (Builder $inner) => $inner->where('title', 'like', $term)
                ->orWhereHas('customerAccount', fn (Builder $account) => $account->where('name', 'like', $term))
                ->orWhere('number', trim($input['q']))
                ->when($number !== null, fn (Builder $byId) => $byId->orWhere('id', $number)));
        }

        return SalesDocumentResource::collection($query->latest('id')->paginate(20)->withQueryString());
    }

    private function lockRevision(int $id, int $revision): SalesDocument
    {
        $record = SalesDocument::query()->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This document has changed. Refresh before trying again.');

        return $record;
    }

    private function draftRules(): array
    {
        return [
            'title' => ['required', 'string', 'max:180'],
            'notes' => ['nullable', 'string', 'max:3000'],
            'issue_date' => ['nullable', 'date_format:Y-m-d'],
            'due_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:issue_date'],
            'discount_cents' => ['nullable', 'integer', 'between:0,100000000000'],
            'discount_percent_bp' => ['nullable', 'integer', 'between:0,10000'],
            'adjustment_cents' => ['nullable', 'integer', 'between:-100000000000,100000000000'],
            'tax_basis_points' => ['nullable', 'integer', 'between:0,5000'],
            'recurrence' => ['nullable', 'string', Rule::in(array_keys(SalesDocument::RECURRENCES))],
            'recurrence_ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:issue_date'],
            'items' => ['required', 'list', 'array', 'min:1', 'max:40'],
            'items.*' => ['required', 'array:description,quantity,unit_cents,taxes'],
            'items.*.description' => ['required', 'string', 'max:200'],
            'items.*.quantity' => ['required', 'numeric', 'decimal:0,2', 'between:0.01,100000'],
            'items.*.unit_cents' => ['required', 'integer', 'between:0,1000000000'],
            'items.*.taxes' => ['nullable', 'list', 'array', 'max:3'],
            'items.*.taxes.*' => ['required', 'array:name,rate_milli'],
            'items.*.taxes.*.name' => ['required', 'string', 'max:60'],
            'items.*.taxes.*.rate_milli' => ['required', 'integer', 'between:0,100000'],
            'schedule' => ['nullable', 'list', 'array', 'min:2', 'max:12'],
            'schedule.*' => ['required', 'array:label,percent_bp,amount_cents,due_days'],
            'schedule.*.label' => ['required', 'string', 'max:60'],
            'schedule.*.percent_bp' => ['required_without:schedule.*.amount_cents', 'nullable', 'integer', 'between:1,10000'],
            'schedule.*.amount_cents' => ['required_without:schedule.*.percent_bp', 'nullable', 'integer', 'between:1,100000000000'],
            'schedule.*.due_days' => ['nullable', 'integer', 'between:0,3650'],
        ];
    }

    private function draftValues(array $input, string $kind): array
    {
        $items = [];
        foreach ($input['items'] as $item) {
            $quantity = round((float) $item['quantity'], 2);
            $taxes = [];
            foreach ($item['taxes'] ?? [] as $tax) {
                // The same named rate twice on one line would tax it twice.
                $taxes[trim($tax['name']).'|'.(int) $tax['rate_milli']] = ['name' => trim($tax['name']), 'rate_milli' => (int) $tax['rate_milli']];
            }
            $items[] = array_filter([
                'description' => $item['description'],
                'quantity' => $quantity == floor($quantity) ? (int) $quantity : $quantity,
                'unit_cents' => (int) $item['unit_cents'],
                'taxes' => array_values($taxes) ?: null,
            ], fn ($value) => $value !== null);
        }
        if (SalesDocument::hasLineTaxes($items) && (int) ($input['tax_basis_points'] ?? 0) > 0) {
            throw ValidationException::withMessages(['tax_basis_points' => 'Use either taxes on lines or one tax rate for the whole document, not both.']);
        }
        // A percentage discount is worked out from the subtotal each time the lines change.
        $percent = (int) ($input['discount_percent_bp'] ?? 0);
        $discount = $percent > 0
            ? SalesDocument::percentOf(SalesDocument::totals($items, 0, 0)['subtotal_cents'], $percent)
            : (int) ($input['discount_cents'] ?? 0);
        $totals = SalesDocument::totals($items, $discount, (int) ($input['tax_basis_points'] ?? 0), (int) ($input['adjustment_cents'] ?? 0));
        if ($totals['subtotal_cents'] > 100_000_000_000) {
            throw ValidationException::withMessages(['items' => 'The total exceeds the document limit.']);
        }
        if ($discount > $totals['subtotal_cents']) {
            throw ValidationException::withMessages(['discount_cents' => 'The discount can’t be more than the subtotal.']);
        }
        if ($totals['total_cents'] < 0) {
            throw ValidationException::withMessages(['adjustment_cents' => 'The adjustment can’t bring the total below zero.']);
        }
        $recurrence = $kind === 'invoice' ? ($input['recurrence'] ?? null) : null;
        $schedule = $kind === 'credit_note' || empty($input['schedule']) ? null : array_map(fn (array $step) => array_filter([
            'label' => $step['label'],
            'percent_bp' => isset($step['amount_cents']) ? null : (int) $step['percent_bp'],
            'amount_cents' => isset($step['amount_cents']) ? (int) $step['amount_cents'] : null,
            'due_days' => isset($step['due_days']) ? (int) $step['due_days'] : null,
        ], fn ($value) => $value !== null) + ['due_days' => null], array_values($input['schedule']));
        if ($schedule !== null) {
            $this->checkSchedule($schedule, $totals['total_cents']);
        }

        return [
            'title' => $input['title'],
            'notes' => $input['notes'] ?? null,
            'items' => $items,
            'schedule' => $schedule,
            'issue_date' => $input['issue_date'] ?? null,
            'due_date' => $input['due_date'] ?? null,
            'tax_basis_points' => (int) ($input['tax_basis_points'] ?? 0),
            'discount_percent_bp' => $percent > 0 ? $percent : null,
            'recurrence' => $recurrence,
            'recurrence_ends_on' => $recurrence === null ? null : ($input['recurrence_ends_on'] ?? null),
        ] + $totals;
    }

    /**
     * Fixed amounts come off the top; percentages split what is left and must add up to 100%.
     * When every step is a fixed amount, they must add up to the total.
     *
     * @param  list<array<string, mixed>>  $schedule
     */
    private function checkSchedule(array $schedule, int $total): void
    {
        $fixed = array_sum(array_map(fn (array $step): int => (int) ($step['amount_cents'] ?? 0), $schedule));
        $percent = array_filter($schedule, fn (array $step): bool => isset($step['percent_bp']));
        $message = match (true) {
            $fixed > $total => 'The fixed amounts in the payment schedule are more than the total.',
            $percent === [] && $fixed !== $total => 'With only fixed amounts, the payment schedule must add up to the total.',
            $percent !== [] && array_sum(array_column($percent, 'percent_bp')) !== 10000 => $fixed > 0
                ? 'The percentages must add up to 100% of what is left after the fixed amounts.'
                : 'The payment schedule must add up to 100%.',
            $percent !== [] && $fixed === $total && $total > 0 => 'The fixed amounts already cover the total, so remove the percentage steps.',
            default => null,
        };
        if ($message !== null) {
            throw ValidationException::withMessages(['schedule' => $message]);
        }
    }
}
