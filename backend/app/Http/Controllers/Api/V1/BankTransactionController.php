<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\BankFeed;
use App\Models\BankTransaction;
use App\Models\LedgerAccount;
use App\Models\LedgerEntry;
use App\Support\Bank\BankMatching;
use App\Support\Ledger\AccountTypes;
use App\Support\Ledger\LedgerReports;
use App\Support\Permissions;
use App\Support\Phrases;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/**
 * Sorting bank transactions: match them to what the books already have, add them to an account, or
 * leave them out. Reading needs accounting.view; everything else needs accounting.manage.
 */
class BankTransactionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $input = $request->validate([
            'feed' => ['required', 'integer', 'min:1'],
            'view' => ['nullable', Rule::in(['review', 'sorted', 'excluded'])],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $feed = BankFeed::query()->findOrFail($input['feed']);
        $statuses = match ($input['view'] ?? 'review') {
            'sorted' => ['matched', 'added'], 'excluded' => ['excluded'], default => ['review'],
        };
        $page = $feed->transactions()->with(['matches', 'categoryAccount:id,name,number', 'sorter:id,name'])->whereIn('status', $statuses)
            ->when(filled($input['q'] ?? null), function ($query) use ($input): void {
                $term = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $input['q']).'%';
                $cents = preg_match('/\A\$?([\d,]{1,12})(?:\.(\d{2}))?\z/', trim($input['q']), $part) ? (int) str_replace(',', '', $part[1]) * 100 + (int) ($part[2] ?? 0) : null;
                $query->where(fn ($inner) => $inner->where('description', 'like', $term)->orWhere('note', 'like', $term)
                    ->when($cents, fn ($amount) => $amount->orWhereIn('amount_cents', [$cents, -$cents])));
            })
            ->orderByDesc('posted_on')->orderByDesc('id')->paginate(25)->withQueryString();
        $rows = collect($page->items());
        $reviewing = $statuses === ['review'];
        $suggested = $reviewing ? BankMatching::suggest($feed, $rows) : [];
        $before = $reviewing ? $this->lastTime($rows) : [];

        return response()->json([
            'data' => $rows->map(fn (BankTransaction $row): array => $this->present($row) + ($reviewing ? [
                'match' => $suggested[$row->id]['match'] ?? null, 'possible' => $suggested[$row->id]['possible'] ?? 0, 'suggested_account_id' => $before[$row->id] ?? null,
            ] : []))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'accounts' => $reviewing ? $this->accounts($feed) : []],
        ]);
    }

    public function show(Request $request, int $transaction): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $input = $request->validate(['q' => ['nullable', 'string', 'max:100']]);
        $record = BankTransaction::query()->with(['feed', 'matches', 'categoryAccount:id,name,number', 'sorter:id,name'])->findOrFail($transaction);
        $review = $record->status === 'review' && $record->feed->ledger_account_id !== null;

        return response()->json(['data' => $this->present($record) + [
            'feed' => ['id' => $record->feed->id, 'name' => $record->feed->name, 'mask' => $record->feed->mask],
            'suggested_account_id' => $review ? ($this->lastTime(collect([$record]))[$record->id] ?? null) : null,
            'candidates' => $review ? BankMatching::candidates($record, $input['q'] ?? null) : [],
        ], 'meta' => ['accounts' => $review ? $this->accounts($record->feed) : []]]);
    }

    /** Sorts one transaction. */
    public function sort(Request $request, int $transaction): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $input = $request->validate([
            'matches' => ['sometimes', 'array', 'max:50'],
            'matches.*.entry_id' => ['required', 'integer', 'min:1'],
            'matches.*.account_id' => ['required', 'integer', 'min:1'],
            'splits' => ['sometimes', 'array', 'max:30'],
            'splits.*.account_id' => ['required', 'integer', Rule::exists('ledger_accounts', 'id')->where('active', true)],
            'splits.*.amount_cents' => ['required', 'integer', 'between:-99999999999,99999999999', 'not_in:0'],
            'splits.*.description' => ['nullable', 'string', 'max:255'],
            'note' => ['nullable', 'string', 'max:255'],
        ], [
            'splits.*.account_id.required' => 'Choose an account on every line.', 'splits.*.account_id.exists' => 'Choose an active account on every line.',
            'splits.*.amount_cents.required' => 'Enter an amount on every line.', 'splits.*.amount_cents.not_in' => 'Enter an amount on every line.',
        ]);
        if (($input['matches'] ?? []) === [] && ($input['splits'] ?? []) === []) {
            throw ValidationException::withMessages(['total' => 'Choose an entry to match or an account to add it to.']);
        }
        $record = $this->sortOnce($transaction, $input['matches'] ?? [], array_map(fn (array $split): array => [
            'account_id' => (int) $split['account_id'], 'amount_cents' => (int) $split['amount_cents'], 'description' => filled($split['description'] ?? null) ? trim($split['description']) : null,
        ], array_values($input['splits'] ?? [])), $request->user()->id, filled($input['note'] ?? null) ? trim($input['note']) : null);

        return response()->json(['data' => $this->present($record->fresh(['matches', 'categoryAccount:id,name,number', 'sorter:id,name']))]);
    }

    /** Confirms several suggested matches at once. One that stopped being possible is skipped, not guessed again. */
    public function confirm(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $input = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:25'],
            'items.*.id' => ['required', 'integer', 'min:1'],
            'items.*.entry_id' => ['required', 'integer', 'min:1'],
            'items.*.account_id' => ['required', 'integer', 'min:1'],
        ]);
        $done = 0;
        foreach ($input['items'] as $item) {
            try {
                $this->sortOnce((int) $item['id'], [['entry_id' => (int) $item['entry_id'], 'account_id' => (int) $item['account_id']]], [], $request->user()->id, null);
                $done++;
            } catch (ValidationException|HttpExceptionInterface) {
                continue;
            }
        }

        return response()->json(['data' => ['confirmed' => $done, 'skipped' => count($input['items']) - $done]]);
    }

    /** Leaves a transaction out of the books, such as a duplicate or a personal charge. */
    public function exclude(Request $request, int $transaction): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        DB::transaction(function () use ($request, $transaction): void {
            $record = BankTransaction::query()->lockForUpdate()->findOrFail($transaction);
            abort_unless($record->status === 'review', 409, 'This transaction is already sorted. Undo it first.');
            $record->forceFill(['status' => 'excluded', 'note' => null, 'sorted_by' => $request->user()->id, 'sorted_at' => now()])->save();
        });

        return response()->json(['data' => ['id' => $transaction, 'status' => 'excluded']]);
    }

    /** Back to review. What it posted leaves the books. */
    public function undo(int $transaction): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        DB::transaction(function () use ($transaction): void {
            $record = BankTransaction::query()->lockForUpdate()->findOrFail($transaction);
            abort_if($record->status === 'review', 409, 'This transaction is already waiting to be sorted.');
            $entry = LedgerEntry::query()->where('source_type', 'bank')->where('source_id', $record->id)->first();
            abort_if($entry?->isReconciled() ?? false, 409, 'This transaction cleared in a finished reconciliation. Undo that reconciliation first.');
            BankMatching::undo($record);
        });

        return response()->json(['data' => ['id' => $transaction, 'status' => 'review']]);
    }

    // ----- Helpers ------------------------------------------------------------------------

    /**
     * @param  list<array{entry_id: int, account_id: int}>  $matches
     * @param  list<array{account_id: int, amount_cents: int, description: ?string}>  $splits
     */
    private function sortOnce(int $id, array $matches, array $splits, int $userId, ?string $note): BankTransaction
    {
        try {
            return BankMatching::sort($id, $matches, $splits, $userId, $note);
        } catch (UniqueConstraintViolationException) {
            // Someone else matched the same entry a moment earlier.
            abort(409, 'That entry was just matched to another transaction. Reload the page.');
        }
    }

    /**
     * The account the same merchant went to last time, for money going the same way.
     *
     * @param  Collection<int, BankTransaction>  $rows
     * @return array<int, int> transaction id => account id
     */
    private function lastTime(Collection $rows): array
    {
        $latest = BankTransaction::query()->whereIn('merchant_key', $rows->pluck('merchant_key')->unique()->all())->where('status', 'added')->whereNotNull('category_account_id')
            ->whereHas('categoryAccount', fn ($query) => $query->where('active', true))
            ->selectRaw('merchant_key, CASE WHEN amount_cents > 0 THEN 1 ELSE 0 END as money_in, MAX(id) as last_id')->groupBy('merchant_key', 'money_in')->get();
        $accounts = BankTransaction::query()->whereIn('id', $latest->pluck('last_id'))->pluck('category_account_id', 'id');
        $byKey = $latest->mapWithKeys(fn ($row): array => [$row->merchant_key.'|'.$row->money_in => (int) $accounts[$row->last_id]]);

        return $rows->mapWithKeys(fn (BankTransaction $row): array => [$row->id => $byKey[$row->merchant_key.'|'.($row->amount_cents > 0 ? 1 : 0)] ?? null])->filter()->all();
    }

    /** @return list<array<string, mixed>> */
    private function accounts(BankFeed $feed): array
    {
        return LedgerReports::accounts()->where('active', true)->where('id', '!=', $feed->ledger_account_id)->map(fn (LedgerAccount $account): array => [
            'id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type, 'group' => AccountTypes::group($account->type), 'active' => true,
        ])->values()->all();
    }

    /** @return array<string, mixed> */
    private function present(BankTransaction $row): array
    {
        $sorted = $row->isSorted();
        $entry = $sorted ? LedgerEntry::query()->with('lines.account:id,name,number')->where('source_type', 'bank')->where('source_id', $row->id)->first() : null;
        $matched = ! $sorted || $row->matches->isEmpty() ? [] : $row->matches->map(function ($match): array {
            $source = LedgerEntry::query()->where('source_type', $match->source_type)
                ->where(fn ($query) => $query->where('source_id', $match->source_id)->orWhere(fn ($own) => $own->whereNull('source_id')->where('id', $match->source_id)))->first();

            return ['entry_id' => $source?->id, 'memo' => Phrases::book($source?->memo, $source?->isManual() ?? false), 'number' => Phrases::book($source?->number, $source?->isManual() ?? false), 'date' => $source?->entry_date->toDateString(), 'source_type' => $match->source_type, 'amount_cents' => $match->amount_cents];
        })->all();

        return [
            'id' => $row->id, 'date' => $row->posted_on->toDateString(), 'description' => Phrases::book($row->description), 'amount_cents' => $row->amount_cents,
            'category' => Phrases::label($row->category), 'check_number' => $row->check_number, 'status' => $row->status, 'note' => Phrases::error($row->note),
            'bank_change' => $row->bank_change, 'entry_id' => $entry?->id, 'matched' => $matched,
            // Where the money went in the books, other than the bank account itself.
            'posted_to' => $entry === null || $matched !== [] ? [] : $entry->lines->slice(1)->map(fn ($line): array => ['name' => $line->account->name, 'number' => $line->account->number])->values()->all(),
            'sorted_by' => $row->sorter?->name, 'sorted_at' => $row->sorted_at?->toIso8601String(),
        ];
    }
}
