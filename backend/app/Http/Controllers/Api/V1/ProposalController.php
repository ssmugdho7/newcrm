<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\AgreementResource;
use App\Http\Resources\SalesDocumentResource;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\DocumentNumberSequence;
use App\Models\RecordActivity;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\LineItems;
use App\Support\Permissions;
use App\Support\ProposalList;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * The Proposals page: its list, counters, board and file, moving a proposal between states, and turning one into an
 * estimate or an invoice. Writing, sending and signing them is in AgreementController, shared with contracts.
 */
class ProposalController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    /** How many cards each column of the board loads. The list has the rest. */
    private const BOARD_LIMIT = 50;

    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(ProposalList::rules() + [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 20, 25, 50, 100, 500])],
            'with_fields' => ['sometimes', 'boolean'],
        ]);
        $query = $this->filtered($request->user(), $input);
        ProposalList::sort($query, $input);

        return AgreementController::page($query, $input, 'proposal');
    }

    /** How many proposals are in each state and what they come to, plus what the filters can offer. */
    public function summary(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(['year' => ['nullable', 'integer', 'between:1990,2100']]);
        $states = [];
        foreach ([...ProposalList::BOARD, 'expired'] as $state) {
            $query = Agreement::query()->where('kind', 'proposal');
            ProposalList::apply($query, ['state' => $state, 'year' => $input['year'] ?? null]);
            $row = $query->toBase()->selectRaw('count(*) as total, coalesce(sum(value_cents), 0) as amount')->first();
            $states[] = ['state' => $state, 'count' => (int) $row->total, 'total_cents' => (int) $row->amount];
        }
        $all = Agreement::query()->where('kind', 'proposal');

        return response()->json(['data' => [
            'total' => (clone $all)->count(),
            'trash' => Agreement::onlyTrashed()->where('kind', 'proposal')->count(),
            'states' => $states,
            'years' => (clone $all)->whereNotNull('proposal_date')->toBase()->pluck('proposal_date')->map(fn (string $day): int => (int) substr($day, 0, 4))->unique()->sortDesc()->values(),
            'team' => User::query()->whereIn('id', (clone $all)->whereNotNull('assigned_to')->select('assigned_to'))->orderBy('name')->get(['id', 'name']),
        ]]);
    }

    /** The same proposals in columns, one per state. */
    public function board(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(array_diff_key(ProposalList::rules(), ['state' => true]));
        $columns = [];
        foreach (ProposalList::BOARD as $state) {
            $query = $this->filtered($request->user(), ['state' => $state] + $input);
            $row = (clone $query)->toBase()->select(DB::raw('count(*) as total, coalesce(sum(value_cents), 0) as amount'))->first();
            ProposalList::sort($query, $input);
            $columns[] = ['state' => $state, 'count' => (int) $row->total, 'total_cents' => (int) $row->amount, 'proposals' => AgreementResource::collection($query->limit(self::BOARD_LIMIT)->get())];
        }

        return response()->json(['data' => $columns]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(ProposalList::rules());
        $query = $this->filtered($request->user(), $input);
        ProposalList::sort($query, $input);
        $lines = [['#', 'Subject', 'To', 'Total', 'Date', 'Open until', 'Project', 'Assigned to', 'Tags', 'Date created', 'Status']];
        $rows = $query->limit(self::EXPORT_LIMIT)->get();
        $tags = RecordTag::namesFor('proposal', $rows->pluck('id')->all());
        foreach ($rows as $row) {
            $lines[] = [$row->number(), $row->title, $row->to_name ?: ($row->customerAccount?->name ?? $row->lead?->name), number_format($row->value_cents / 100, 2, '.', ''),
                $row->proposal_date?->toDateString(), $row->valid_until?->toDateString(), $row->project?->name, $row->assignee?->name, implode(', ', $tags[$row->id] ?? []),
                $row->created_at?->setTimezone('America/New_York')->toDateString(), $row->status === 'sent' && $row->isExpired() ? 'expired' : ProposalList::stateOf($row)];
        }

        return CsvFile::download('proposals', $lines);
    }

    /**
     * Moves a proposal to another state without an email, from the board or its page. A draft that leaves drafts is
     * filled in as if it was sent. Only an administrator can undo a signature the customer drew, on the proposal's page.
     */
    public function move(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'state' => ['required', Rule::in(ProposalList::BOARD)]]);
        $record = DB::transaction(function () use ($request, $agreement, $input): Agreement {
            $record = AgreementController::lockRevision($agreement, (int) $input['revision']);
            abort_unless($record->kind === 'proposal', 404);
            self::toState($record, $input['state'], $request->user());
            $record->forceFill(['revision' => $record->revision + 1])->save();

            return $record;
        }, 3);

        return response()->json(['data' => ['id' => $record->id, 'status' => $record->status, 'stage' => $record->stage, 'revision' => $record->revision]]);
    }

    /** A draft estimate or invoice with the proposal's lines. The proposal counts as accepted, as in the legacy CRM. */
    public function convert(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['to' => ['required', Rule::in(['estimate', 'invoice'])]]);
        $document = DB::transaction(function () use ($request, $agreement, $input): SalesDocument {
            $record = Agreement::query()->where('kind', 'proposal')->lockForUpdate()->findOrFail($agreement);
            abort_if($record->salesDocument()->exists(), 409, 'This proposal already became an estimate or an invoice.');
            abort_if(in_array($record->status, ['declined', 'void'], true), 409, 'A declined or withdrawn proposal can’t become an estimate or an invoice.');
            // A lead that became a customer since then is billed as that customer.
            $customer = $record->customer_account_id ?? CustomerAccount::query()->where('source_lead_id', $record->lead_id ?? 0)->value('id');
            abort_if($customer === null, 409, 'Turn the lead into a customer first. Estimates and invoices belong to a customer.');
            if ($record->status !== 'accepted') {
                ContractController::signByHand($record, $request->user());
            }
            $record->forceFill(['customer_account_id' => $customer, 'lead_id' => null, 'revision' => $record->revision + 1])->save();

            $lines = empty($record->items)
                ? LineItems::values(['items' => [['description' => $record->title, 'quantity' => 1, 'unit_cents' => $record->value_cents]]])
                : $record->only(LineItems::COLUMNS) + ['total_cents' => $record->value_cents];
            $defaults = DocumentNumberSequence::query()->find($input['to']);
            $document = new SalesDocument;
            $document->forceFill($lines + [
                'proposal_id' => $record->id, 'customer_account_id' => $customer, 'project_id' => $record->project_id, 'sale_agent_id' => $record->assigned_to,
                'created_by' => $request->user()->id, 'kind' => $input['to'], 'status' => 'draft', 'revision' => 1,
                'title' => $record->title, 'reference' => $record->number(), 'notes' => $defaults?->default_notes, 'terms' => $defaults?->default_terms,
                'issue_date' => BusinessDay::today(),
            ])->save();
            RecordTag::replace($input['to'], $document->id, RecordTag::of('proposal', $record->id));
            RecordActivity::document($document, 'created', 'Created this '.$input['to'].' from proposal '.$record->number());

            return $document;
        }, 3);

        return (new SalesDocumentResource($document))->response()->setStatusCode(201);
    }

    private static function toState(Agreement $record, string $state, User $by): void
    {
        if (ProposalList::stateOf($record) === $state) {
            return;
        }
        abort_if($record->status === 'accepted' && $record->marked_signed_at === null, 409, 'The customer signed this proposal. An administrator can clear the signature on its page.');
        abort_if($record->status === 'accepted' && $record->salesDocument()->exists(), 409, 'This proposal already became an estimate or an invoice.');
        if ($record->status === 'accepted') {
            ContractController::unsign($record);
        }
        if ($state === 'draft') {
            AgreementController::clearAnswer($record, 'draft');
            $record->voided_at = null;

            return;
        }
        if ($state === 'accepted') {
            if (! $record->isEditable()) {
                AgreementController::clearAnswer($record, 'sent');
            }
            ContractController::signByHand($record, $by);

            return;
        }
        if ($record->status === 'draft') {
            AgreementController::prepareToSend($record);
            $record->sent_at = now();
        }
        $record->forceFill(['status' => $state === 'declined' ? 'declined' : 'sent', 'stage' => in_array($state, Agreement::STAGES, true) ? $state : null,
            'declined_at' => $state === 'declined' ? now() : null, 'voided_at' => null]);
    }

    /** @param array<string, mixed> $input */
    private function filtered(User $user, array $input): Builder
    {
        $query = AgreementController::summaryQuery()->where('kind', 'proposal')->with('assignee:id,name');
        AgreementController::search($query, $input['q'] ?? null);
        RecordTag::filter($query, $user, $input['tag'] ?? null, 'proposal');
        ProposalList::apply($query, $input);

        return $query;
    }
}
