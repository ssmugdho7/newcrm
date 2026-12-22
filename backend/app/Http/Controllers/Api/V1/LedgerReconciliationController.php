<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\BankFeed;
use App\Models\BankMatch;
use App\Models\LedgerAccount;
use App\Models\LedgerEntry;
use App\Models\LedgerLine;
use App\Models\LedgerReconciliation;
use App\Support\BusinessDay;
use App\Support\Ledger\AccountTypes;
use App\Support\Ledger\LedgerReports;
use App\Support\Permissions;
use App\Support\Phrases;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Bank, cash and card reconciliations: tick off the ledger lines that appear on a statement until
 * the cleared balance matches the statement's ending balance. Reading needs accounting.view;
 * starting, ticking, finishing and undoing need accounting.manage.
 */
class LedgerReconciliationController extends Controller
{
    public const TYPES = ['bank', 'cash', 'credit_card'];

    /** Most lines a reconciliation lists at once. */
    public const LINE_LIMIT = 2000;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $input = $request->validate(['account' => ['nullable', 'integer', 'min:1']]);
        $balances = LedgerReports::netByAccount(null, BusinessDay::date());
        $history = LedgerReconciliation::query()->with('finisher:id,name')
            ->when($input['account'] ?? null, fn ($query, $account) => $query->where('ledger_account_id', $account))
            ->orderByDesc('statement_date')->orderByDesc('id')->limit(100)->get();
        $byAccount = $history->groupBy('ledger_account_id');

        return response()->json([
            'data' => LedgerReports::accounts()->whereIn('type', self::TYPES)->filter(fn (LedgerAccount $account): bool => $account->active || $byAccount->has($account->id))
                ->map(function (LedgerAccount $account) use ($balances, $byAccount): array {
                    $rows = $byAccount->get($account->id, collect());
                    $last = $rows->firstWhere('status', 'finished');
                    $open = $rows->firstWhere('status', 'in_progress');

                    return [
                        'id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type, 'active' => $account->active,
                        'balance_cents' => $this->sign($account) * ($balances[$account->id] ?? 0),
                        'last_reconciled' => $last ? ['id' => $last->id, 'statement_date' => $last->statement_date->toDateString(), 'statement_balance_cents' => $last->statement_balance_cents] : null,
                        'in_progress_id' => $open?->id,
                    ];
                })->values()->all(),
            'history' => $history->map(fn (LedgerReconciliation $row): array => $this->summary($row))->all(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $input = $request->validate([
            'account_id' => ['required', 'integer', Rule::exists('ledger_accounts', 'id')->whereIn('type', self::TYPES)->where('active', true)],
            'statement_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1990-01-01', 'before_or_equal:2100-12-31'],
            'statement_balance_cents' => ['required', 'integer', 'between:-99999999999,99999999999'],
        ], ['account_id.exists' => 'Choose an active bank, cash or credit card account.']);
        $reconciliation = DB::transaction(function () use ($request, $input): LedgerReconciliation {
            $account = LedgerAccount::query()->lockForUpdate()->findOrFail($input['account_id']);
            abort_if(LedgerReconciliation::query()->where('ledger_account_id', $account->id)->where('status', 'in_progress')->exists(), 409, 'This account already has a reconciliation in progress. Finish or undo it first.');
            $last = $this->lastFinished($account->id);
            if ($last !== null && $input['statement_date'] <= $last->statement_date->toDateString()) {
                throw ValidationException::withMessages(['statement_date' => 'Choose a date after the last reconciled statement ('.$last->statement_date->format('M j, Y').').']);
            }

            return LedgerReconciliation::query()->create([
                'ledger_account_id' => $account->id, 'statement_date' => $input['statement_date'],
                'statement_balance_cents' => (int) $input['statement_balance_cents'], 'opening_balance_cents' => $last?->statement_balance_cents ?? 0,
                'status' => 'in_progress', 'created_by' => $request->user()->id,
            ]);
        });

        return response()->json(['data' => $this->detail($reconciliation)], 201);
    }

    public function show(int $reconciliation): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);

        return response()->json(['data' => $this->detail(LedgerReconciliation::query()->findOrFail($reconciliation))]);
    }

    /** Changes the statement figures and which lines are cleared, while in progress. */
    public function update(Request $request, int $reconciliation): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerReconciliation::query()->findOrFail($reconciliation);
        abort_if($record->isFinished(), 409, 'This reconciliation is finished. Undo it to change it.');
        $input = $request->validate([
            'statement_date' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:1990-01-01', 'before_or_equal:2100-12-31'],
            'statement_balance_cents' => ['sometimes', 'integer', 'between:-99999999999,99999999999'],
            'cleared' => ['sometimes', 'array', 'max:'.self::LINE_LIMIT],
            'cleared.*' => ['integer', 'min:1'],
        ]);
        DB::transaction(function () use ($record, $input): void {
            if (isset($input['statement_date'])) {
                $last = $this->lastFinished($record->ledger_account_id);
                if ($last !== null && $input['statement_date'] <= $last->statement_date->toDateString()) {
                    throw ValidationException::withMessages(['statement_date' => 'Choose a date after the last reconciled statement ('.$last->statement_date->format('M j, Y').').']);
                }
                $record->statement_date = CarbonImmutable::parse($input['statement_date']);
            }
            if (isset($input['statement_balance_cents'])) {
                $record->statement_balance_cents = (int) $input['statement_balance_cents'];
            }
            $record->save();
            // Lines dated after a moved statement date drop out.
            $eligible = $this->eligible($record)->pluck('ledger_lines.id')->map(fn ($id): int => (int) $id)->all();
            LedgerLine::query()->where('reconciliation_id', $record->id)->whereNotIn('id', $eligible)->update(['reconciliation_id' => null]);
            if (array_key_exists('cleared', $input)) {
                $wanted = array_values(array_intersect($eligible, array_map('intval', $input['cleared'])));
                LedgerLine::query()->where('reconciliation_id', $record->id)->whereNotIn('id', $wanted)->update(['reconciliation_id' => null]);
                LedgerLine::query()->whereIn('id', $wanted)->whereNull('reconciliation_id')->update(['reconciliation_id' => $record->id]);
            }
        });

        return response()->json(['data' => $this->detail($record->fresh())]);
    }

    public function finish(Request $request, int $reconciliation): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerReconciliation::query()->findOrFail($reconciliation);
        abort_if($record->isFinished(), 409, 'This reconciliation is already finished.');
        $cleared = $this->clearedBalance($record);
        if ($cleared !== $record->statement_balance_cents) {
            throw ValidationException::withMessages(['cleared' => 'The cleared balance is '.$this->dollars($cleared).' and the statement says '.$this->dollars($record->statement_balance_cents).'. Tick or untick lines until the difference is zero.']);
        }
        $record->forceFill(['status' => 'finished', 'cleared_balance_cents' => $cleared, 'finished_at' => now(), 'finished_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->detail($record->fresh())]);
    }

    /** Undoes the account's latest reconciliation: its lines become uncleared again. */
    public function destroy(int $reconciliation): Response
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerReconciliation::query()->findOrFail($reconciliation);
        $latest = LedgerReconciliation::query()->where('ledger_account_id', $record->ledger_account_id)->orderByDesc('statement_date')->orderByDesc('id')->first();
        abort_unless($latest?->is($record) || ! $record->isFinished(), 409, 'Undo the later reconciliations of this account first.');
        DB::transaction(function () use ($record): void {
            LedgerLine::query()->where('reconciliation_id', $record->id)->update(['reconciliation_id' => null]);
            $record->delete();
        });

        return response()->noContent();
    }

    // ----- Helpers ------------------------------------------------------------------------

    private function lastFinished(int $account): ?LedgerReconciliation
    {
        return LedgerReconciliation::query()->where('ledger_account_id', $account)->where('status', 'finished')
            ->orderByDesc('statement_date')->orderByDesc('id')->first();
    }

    /** Assets go up with debits; a credit card owes more with credits. */
    private function sign(LedgerAccount $account): int
    {
        return AccountTypes::debitNormal($account->type) ? 1 : -1;
    }

    /** Lines on the account up to the statement date that are not cleared elsewhere, or cleared here. */
    private function eligible(LedgerReconciliation $record): Builder
    {
        return DB::table('ledger_lines')->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')
            ->where('ledger_lines.ledger_account_id', $record->ledger_account_id)
            ->where(fn ($query) => $query->whereNull('ledger_lines.reconciliation_id')->orWhere('ledger_lines.reconciliation_id', $record->id))
            ->when(! $record->isFinished(), fn ($query) => $query->where('ledger_entries.entry_date', '<=', $record->statement_date->toDateString()))
            ->when($record->isFinished(), fn ($query) => $query->where('ledger_lines.reconciliation_id', $record->id));
    }

    private function clearedBalance(LedgerReconciliation $record): int
    {
        $sum = LedgerLine::query()->where('reconciliation_id', $record->id)->selectRaw('COALESCE(SUM(debit_cents), 0) as debit, COALESCE(SUM(credit_cents), 0) as credit')->first();

        return $record->opening_balance_cents + $this->sign($record->account) * ((int) $sum->debit - (int) $sum->credit);
    }

    /** @return array<string, mixed> */
    private function summary(LedgerReconciliation $record): array
    {
        return [
            'id' => $record->id, 'account_id' => $record->ledger_account_id, 'statement_date' => $record->statement_date->toDateString(),
            'statement_balance_cents' => $record->statement_balance_cents, 'opening_balance_cents' => $record->opening_balance_cents,
            'status' => $record->status, 'finished_at' => $record->finished_at?->toIso8601String(), 'finished_by' => $record->finisher?->name,
        ];
    }

    /** @return array<string, mixed> */
    private function detail(LedgerReconciliation $record): array
    {
        $record->loadMissing(['account', 'finisher:id,name']);
        $sign = $this->sign($record->account);
        /** @var Collection<int, object> $rows */
        $rows = $this->eligible($record)->orderBy('ledger_entries.entry_date')->orderBy('ledger_entries.id')->orderBy('ledger_lines.id')
            ->limit(self::LINE_LIMIT + 1)
            ->get(['ledger_lines.id', 'ledger_lines.debit_cents', 'ledger_lines.credit_cents', 'ledger_lines.description', 'ledger_lines.reconciliation_id',
                'ledger_entries.id as entry_id', 'ledger_entries.entry_date', 'ledger_entries.number', 'ledger_entries.memo', 'ledger_entries.source_type', 'ledger_entries.source_id']);
        $confirmed = $this->confirmedByBank($record);
        $cleared = $this->clearedBalance($record);
        $latest = LedgerReconciliation::query()->where('ledger_account_id', $record->ledger_account_id)->orderByDesc('statement_date')->orderByDesc('id')->first();

        return $this->summary($record) + [
            'account' => ['id' => $record->account->id, 'name' => $record->account->name, 'number' => $record->account->number, 'type' => $record->account->type],
            'cleared_balance_cents' => $cleared,
            'difference_cents' => $record->statement_balance_cents - $cleared,
            // A finished reconciliation whose cleared lines changed later (a record edited or removed).
            'changed' => $record->isFinished() && $record->cleared_balance_cents !== null && $record->cleared_balance_cents !== $cleared,
            'can_undo' => $latest?->is($record) || ! $record->isFinished(),
            'truncated' => $rows->count() > self::LINE_LIMIT,
            'lines' => $rows->take(self::LINE_LIMIT)->map(fn (object $row): array => [
                'id' => (int) $row->id, 'entry_id' => (int) $row->entry_id, 'date' => substr((string) $row->entry_date, 0, 10), 'number' => Phrases::book($row->number, in_array($row->source_type, LedgerEntry::MANUAL, true)),
                'memo' => Phrases::book($row->memo, in_array($row->source_type, LedgerEntry::MANUAL, true)),
                'description' => Phrases::book($row->description, in_array($row->source_type, LedgerEntry::MANUAL, true)), 'source_type' => $row->source_type,
                'amount_cents' => $sign * ((int) $row->debit_cents - (int) $row->credit_cents),
                'cleared' => (int) $row->reconciliation_id === $record->id,
                'on_feed' => isset($confirmed[$row->source_type.':'.($row->source_id ?? $row->entry_id)]),
            ])->values()->all(),
        ];
    }

    /** @return array<string, true> entries a bank transaction up to the statement date was matched to or added as */
    private function confirmedByBank(LedgerReconciliation $record): array
    {
        $feed = BankFeed::query()->where('ledger_account_id', $record->ledger_account_id)->first();
        if ($feed === null) {
            return [];
        }
        $sorted = fn () => $feed->transactions()->whereIn('status', ['matched', 'added'])->where('posted_on', '<', $record->statement_date->addDay()->toDateString());
        $own = $sorted()->pluck('id')->map(fn ($id): string => 'bank:'.$id);
        $matched = BankMatch::query()->where('ledger_account_id', $record->ledger_account_id)->whereIn('bank_transaction_id', $sorted()->select('id'))
            ->get(['source_type', 'source_id'])->map(fn (BankMatch $match): string => $match->source_type.':'.$match->source_id);

        return array_fill_keys([...$own, ...$matched], true);
    }

    private function dollars(int $cents): string
    {
        return ($cents < 0 ? '-$' : '$').number_format(abs($cents) / 100, 2);
    }
}
