<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\SalesDocumentResource;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\DocumentNumberSequence;
use App\Models\Project;
use App\Models\RecordActivity;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\CustomerMail;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use App\Support\ReceiptPdf;
use App\Support\SalesList;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The estimate, invoice, credit note and payment pages around the documents themselves, as in the legacy CRM:
 * counters, CSV files, what the form offers, copies, the estimate's answer and the payments list.
 */
class SalesWorkspaceController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    /** The counters on top of a list: how many documents are in each state, and what invoices still bring in. */
    public function summary(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(['kind' => ['required', Rule::in(SalesDocument::KINDS)], 'year' => ['nullable', 'integer', 'between:1990,2100']]);
        $kind = $input['kind'];
        $scope = function (?string $state = null) use ($kind, $input): Builder {
            $query = SalesDocument::query()->where('kind', $kind);
            SalesList::apply($query, ['state' => $state, 'year' => $input['year'] ?? null]);

            return $query;
        };
        $states = [];
        foreach (SalesList::STATES[$kind] as $state) {
            $row = $scope($state)->toBase()->selectRaw('count(*) as total, coalesce(sum(total_cents), 0) as amount')->first();
            $states[] = ['state' => $state, 'count' => (int) $row->total, 'total_cents' => (int) $row->amount];
        }
        $owed = fn (string $state): int => (int) $scope($state)->sum(DB::raw('total_cents - paid_cents'));

        return response()->json(['data' => [
            'total' => $scope()->count(),
            'trash' => SalesDocument::onlyTrashed()->where('kind', $kind)->count(),
            'states' => $states,
            'money' => $kind === 'invoice' ? [
                'outstanding_cents' => $owed('unpaid_any'), 'past_due_cents' => $owed('overdue'),
                'paid_cents' => (int) SalesDocument::query()->where('kind', 'invoice')->where('status', 'published')
                    ->when($input['year'] ?? null, fn (Builder $query, int|string $year) => $query->whereBetween('issue_date', [$year.'-01-01', $year.'-12-31']))->sum('paid_cents'),
            ] : null,
            'years' => SalesDocument::query()->where('kind', $kind)->whereNotNull('issue_date')->toBase()->pluck('issue_date')
                ->map(fn (string $day): int => (int) substr($day, 0, 4))->unique()->sortDesc()->values(),
        ]]);
    }

    /** The list as a CSV file, with the filters that are on. */
    public function export(Request $request): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(SalesList::rules() + [
            'kind' => ['required', Rule::in(SalesDocument::KINDS)], 'q' => ['nullable', 'string', 'max:100'],
            'tag' => ['nullable', 'string', 'max:40'], 'customer' => ['nullable', 'integer', 'min:1'],
        ]);
        $query = SalesDocument::query()->where('kind', $input['kind'])->with(['customerAccount:id,name', 'project:id,name', 'saleAgent:id,name', 'convertedInvoice:id,kind,number,source_document_id']);
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        SalesDocumentController::search($query, $input['q'] ?? null);
        RecordTag::filter($query, $request->user(), $input['tag'] ?? null, $input['kind']);
        SalesList::apply($query, $input);
        SalesList::sort($query, $input);
        $money = fn (int $cents): string => number_format($cents / 100, 2, '.', '');
        $lines = [['#', 'Title', 'Customer', 'Project', 'Date', $input['kind'] === 'estimate' ? 'Valid until' : 'Due date', 'Reference', 'Sale agent', 'Total tax', 'Total', 'Paid', 'Balance', 'Status', 'Invoice']];
        foreach ($query->limit(self::EXPORT_LIMIT)->get() as $row) {
            $lines[] = [$row->number(), $row->title, $row->customerAccount?->name, $row->project?->name, $row->issue_date?->toDateString(), $row->due_date?->toDateString(),
                $row->reference, $row->saleAgent?->name, $money($row->tax_cents), $money($row->total_cents), $money($row->paid_cents),
                $row->kind === 'estimate' ? '' : $money($row->balanceCents()), self::state($row), $row->convertedInvoice?->number()];
        }

        return CsvFile::download(str_replace('_', '-', $input['kind']).'s', $lines);
    }

    private static function state(SalesDocument $row): string
    {
        if ($row->status !== 'published') {
            return $row->status;
        }

        return match ($row->kind) {
            'invoice' => (string) $row->paymentStatus(),
            'credit_note' => $row->balanceCents() === 0 ? 'used' : 'open',
            default => $row->answer ?? ($row->convertedInvoice ? 'accepted' : ($row->isExpired() ? 'expired' : 'sent')),
        };
    }

    /** What the form offers: the team, the customer's projects and contacts, their addresses, and the usual texts. */
    public function options(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['customer' => ['nullable', 'integer', 'min:1'], 'kind' => ['nullable', Rule::in(SalesDocument::KINDS)]]);
        $customer = $input['customer'] ?? null;
        $right = PortalPermissions::DOCUMENT_KINDS[$input['kind'] ?? 'invoice'] ?? null;
        $usual = $customer && $right ? CustomerMail::recipients((int) $customer, $right)->pluck('id')->all() : [];

        return response()->json(['data' => [
            'team' => User::query()->where('role', '!=', UserRole::Customer)->whereNull('disabled_at')->orderBy('name')->get(['id', 'name']),
            'projects' => $customer ? Project::query()->where('customer_account_id', $customer)->latest('id')->limit(200)->get(['id', 'name']) : [],
            'contacts' => $customer ? User::query()->where('role', UserRole::Customer)->where('customer_account_id', $customer)->whereNotNull('email')->orderBy('id')->limit(100)->get(['id', 'name', 'email'])
                ->map(fn (User $person): array => ['id' => $person->id, 'name' => $person->name, 'email' => $person->email, 'usual' => in_array($person->id, $usual, true)]) : [],
            'defaults' => DocumentNumberSequence::query()->get()->mapWithKeys(fn (DocumentNumberSequence $kind): array => [$kind->kind => ['notes' => $kind->default_notes, 'terms' => $kind->default_terms]]),
        ]]);
    }

    /** A new draft with the same lines, terms, custom fields and tags, dated today. */
    public function copy(Request $request, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $copy = DB::transaction(function () use ($request, $document): SalesDocument {
            $from = SalesDocument::query()->findOrFail($document);
            $copy = $from->copyAsDraft($from->kind, $request->user()->id, BusinessDay::today(), linked: false);
            $fields = CustomField::query()->where('record_type', $from->kind)->pluck('id');
            foreach (CustomFieldValue::query()->whereIn('custom_field_id', $fields)->where('record_id', $from->id)->get() as $value) {
                CustomFieldValue::create(['custom_field_id' => $value->custom_field_id, 'record_id' => $copy->id, 'value' => $value->value, 'updated_by' => $request->user()->id]);
            }
            RecordTag::replace($from->kind, $copy->id, RecordTag::of($from->kind, $from->id));
            RecordActivity::document($copy, 'created', 'Copied from '.$from->number());

            return $copy;
        }, 3);

        return response()->json(['data' => ['id' => $copy->id]], 201);
    }

    /**
     * Staff record the answer a customer gave by phone or on paper, or take an answer back. Only administrators
     * clear one the customer signed; the history keeps who signed, when and from where.
     */
    public function answer(Request $request, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'answer' => ['present', 'nullable', Rule::in(['accepted', 'declined'])]]);
        DB::transaction(function () use ($request, $document, $input): void {
            $record = $this->locked($document, (int) $input['revision']);
            abort_unless($record->kind === 'estimate' && $record->status === 'published', 409, 'Only a sent estimate can be accepted or declined.');
            abort_if($input['answer'] !== 'accepted' && $record->convertedInvoice()->exists(), 409, 'This estimate already became an invoice.');
            if ($record->signature !== null) {
                abort_unless($request->user()->role === UserRole::Admin, 403, 'Only an administrator can clear a signature.');
                if ($request->input('confirmation') !== 'DELETE') {
                    throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to clear the signature.']);
                }
                RecordActivity::document($record, 'signature.cleared', 'Cleared the signature of '.$record->signer_name.', signed '
                    .$record->answered_at?->setTimezone('America/New_York')->format('M j, Y g:i A').($record->signer_ip ? ' from '.$record->signer_ip : ''));
            }
            $record->forceFill(SalesDocumentController::noAnswer());
            $record->forceFill([
                'answer' => $input['answer'], 'answered_at' => $input['answer'] === null ? null : now(), 'revision' => $record->revision + 1,
            ])->save();
            RecordActivity::document($record, 'answer', $input['answer'] === null ? 'Took the answer back, so the customer can answer again' : 'Marked the estimate as '.$input['answer']);
        }, 3);

        return $this->respond($document);
    }

    /** The private side of a document, which can change whatever its status. */
    public function details(Request $request, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'project_id' => ['sometimes', 'nullable', 'integer'],
            'sale_agent_id' => ['sometimes', 'nullable', 'integer', Rule::exists('users', 'id')->whereNot('role', UserRole::Customer->value)],
            'admin_note' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'reminders_paused' => ['sometimes', 'boolean'],
        ]);
        $record = SalesDocument::query()->findOrFail($document);
        ContractController::checkProject(isset($input['project_id']) ? (int) $input['project_id'] : null, $record->customer_account_id);
        $record->forceFill($input)->save();

        return $this->respond($record->id);
    }

    public function tasks(Request $request, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return ContractController::tasksOf($request->user(), 'sales_document_id', SalesDocument::query()->findOrFail($document)->id);
    }

    /** Every payment recorded, newest first. */
    public function payments(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:100'], 'method' => ['nullable', Rule::in([...SalesPayment::METHODS, SalesPayment::CREDIT])],
            'from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d'], 'customer' => ['nullable', 'integer', 'min:1'],
            'page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', 'integer', 'between:1,500'],
        ]);
        $query = self::filterPayments($input);
        $total = (int) (clone $query)->sum('amount_cents');
        $rows = $query->with(['document:id,kind,number,title,customer_account_id', 'document.customerAccount:id,name', 'recorder:id,name'])
            ->orderByDesc('paid_on')->orderByDesc('id')->paginate((int) ($input['per_page'] ?? 25))->withQueryString();

        return response()->json([
            'data' => $rows->getCollection()->map(fn (SalesPayment $payment): array => [
                'id' => $payment->id, 'amount_cents' => $payment->amount_cents, 'paid_on' => $payment->paid_on->toDateString(), 'method' => $payment->method,
                'reference' => $payment->reference, 'note' => $payment->note, 'recorded_by' => $payment->recorder?->name,
                'invoice' => $payment->document ? ['id' => $payment->document->id, 'number' => $payment->document->number(), 'title' => $payment->document->title] : null,
                'customer' => $payment->document?->customerAccount ? ['id' => $payment->document->customerAccount->id, 'name' => $payment->document->customerAccount->name] : null,
            ]),
            'meta' => ['current_page' => $rows->currentPage(), 'last_page' => $rows->lastPage(), 'total' => $rows->total(), 'amount_cents' => $total],
        ]);
    }

    public function exportPayments(Request $request): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:100'], 'method' => ['nullable', Rule::in([...SalesPayment::METHODS, SalesPayment::CREDIT])],
            'from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d'], 'customer' => ['nullable', 'integer', 'min:1'],
        ]);
        $lines = [['Payment', 'Invoice', 'Customer', 'Date', 'Method', 'Reference', 'Amount', 'Recorded by', 'Note']];
        foreach (self::filterPayments($input)->with(['document:id,kind,number,customer_account_id', 'document.customerAccount:id,name', 'recorder:id,name'])->orderByDesc('paid_on')->orderByDesc('id')->limit(self::EXPORT_LIMIT)->get() as $payment) {
            $lines[] = [$payment->id, $payment->document?->number(), $payment->document?->customerAccount?->name, $payment->paid_on->toDateString(), str_replace('_', ' ', $payment->method),
                $payment->reference, number_format($payment->amount_cents / 100, 2, '.', ''), $payment->recorder?->name, $payment->note];
        }

        return CsvFile::download('payments', $lines);
    }

    /** The receipt for one payment, as a PDF. */
    public function receipt(int $payment): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = SalesPayment::query()->with(['document.customerAccount'])->findOrFail($payment);
        abort_if($record->document === null, 404);

        return response(ReceiptPdf::render($record), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="receipt-'.$record->id.'.pdf"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /**
     * Payments on invoices that still exist. @param array<string, mixed> $input
     *
     * @return Builder<SalesPayment>
     */
    private static function filterPayments(array $input): Builder
    {
        $query = SalesPayment::query()->whereHas('document', fn (Builder $invoice) => $invoice->when($input['customer'] ?? null, fn (Builder $only, int|string $id) => $only->where('customer_account_id', $id)));
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $query->where(fn (Builder $any) => $any->where('reference', 'like', $term)
                ->orWhereHas('document', fn (Builder $invoice) => $invoice->where('number', 'like', $term)->orWhereHas('customerAccount', fn (Builder $account) => $account->where('name', 'like', $term))));
        }

        return $query->when($input['method'] ?? null, fn (Builder $only, string $method) => $only->where('method', $method))
            ->when($input['from'] ?? null, fn (Builder $only, string $day) => $only->where('paid_on', '>=', $day))
            ->when($input['to'] ?? null, fn (Builder $only, string $day) => $only->where('paid_on', '<=', $day));
    }

    private function locked(int $id, int $revision): SalesDocument
    {
        $record = SalesDocument::query()->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This document has changed. Refresh before trying again.');

        return $record;
    }

    private function respond(int $id): JsonResponse
    {
        return (new SalesDocumentResource(SalesDocument::with(['customerAccount:id,name', 'project:id,name', 'saleAgent:id,name'])->findOrFail($id)))->response();
    }
}
