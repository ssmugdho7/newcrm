<?php

namespace App\Support\Bank;

use App\Models\BankFeed;
use App\Models\BankMatch;
use App\Models\BankTransaction;
use App\Models\LedgerEntry;
use App\Support\Ledger\LedgerPosting;
use App\Support\Phrases;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Ties bank transactions to the books.
 *
 * An entry already on the bank's own account is simply matched: nothing new is posted. Payments and
 * expenses usually post to a stand-in account ("Zelle", "Cash"), so matching one of those also posts
 * the move between that account and the real bank account. Anything left over is posted to the accounts
 * the person chooses. Each transaction has at most one entry of its own (source "bank").
 */
final class BankMatching
{
    /** How many days before and after the bank's date an entry is suggested. Checks may take months to clear. */
    private const BEFORE = 30;

    private const AFTER = 7;

    private const CHECK_BEFORE = 180;

    /**
     * Entries (their net amount per account) that a transaction of this feed could be: on the feed's own
     * account, or on a bank or cash account that no feed is linked to. Ones already matched are left out.
     */
    private static function open(BankFeed $feed): Builder
    {
        $linked = BankFeed::query()->whereNotNull('ledger_account_id')->whereKeyNot($feed->id)->pluck('ledger_account_id')->all();

        return DB::table('ledger_lines')->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')
            ->join('ledger_accounts', 'ledger_accounts.id', '=', 'ledger_lines.ledger_account_id')
            ->where(fn ($query) => $query->where('ledger_accounts.id', $feed->ledger_account_id)
                ->orWhere(fn ($other) => $other->whereIn('ledger_accounts.type', ['bank', 'cash'])->whereNotIn('ledger_accounts.id', $linked)))
            // This feed's own postings are already spoken for.
            ->whereNot(fn ($query) => $query->where('ledger_entries.source_type', 'bank')
                ->whereIn('ledger_entries.source_id', fn ($own) => $own->select('id')->from('bank_transactions')->where('bank_feed_id', $feed->id)))
            ->whereNotExists(fn ($query) => $query->select(DB::raw(1))->from('bank_matches')
                ->whereColumn('bank_matches.source_type', 'ledger_entries.source_type')
                ->whereColumn('bank_matches.ledger_account_id', 'ledger_lines.ledger_account_id')
                ->whereRaw('bank_matches.source_id = COALESCE(ledger_entries.source_id, ledger_entries.id)'))
            ->leftJoin('customer_accounts', 'customer_accounts.id', '=', 'ledger_entries.customer_account_id')
            ->leftJoin('ledger_checks', fn ($join) => $join->on('ledger_checks.id', '=', 'ledger_entries.source_id')->where('ledger_entries.source_type', '=', 'check'))
            ->groupBy('ledger_entries.id', 'ledger_entries.entry_date', 'ledger_entries.source_type', 'ledger_entries.source_id', 'ledger_entries.number', 'ledger_entries.memo',
                'ledger_accounts.id', 'ledger_accounts.name', 'ledger_accounts.number', 'customer_accounts.name', 'ledger_checks.check_number')
            ->selectRaw('ledger_entries.id as entry_id, ledger_entries.entry_date, ledger_entries.source_type, ledger_entries.source_id, ledger_entries.number, ledger_entries.memo,
                ledger_accounts.id as account_id, ledger_accounts.name as account_name, ledger_accounts.number as account_number, customer_accounts.name as customer, ledger_checks.check_number,
                SUM(ledger_lines.debit_cents) - SUM(ledger_lines.credit_cents) as net_cents');
    }

    /**
     * The entry each transaction most likely is. Only a sure one is suggested: the only entry of that amount
     * near that date, or the check with that number.
     *
     * @param  Collection<int, BankTransaction>  $transactions  all of one feed
     * @return array<int, array{match: ?array<string, mixed>, possible: int}>
     */
    public static function suggest(BankFeed $feed, Collection $transactions): array
    {
        if ($feed->ledger_account_id === null || $transactions->isEmpty()) {
            return [];
        }
        $amounts = $transactions->pluck('amount_cents')->unique()->values()->all();
        $rows = self::open($feed)
            ->where('ledger_entries.entry_date', '>=', $transactions->min('posted_on')->subDays(self::CHECK_BEFORE)->toDateString())
            ->where('ledger_entries.entry_date', '<', $transactions->max('posted_on')->addDays(self::AFTER + 1)->toDateString())
            ->havingRaw('SUM(ledger_lines.debit_cents) - SUM(ledger_lines.credit_cents) IN ('.implode(',', array_map('intval', $amounts)).')')
            ->orderBy('ledger_entries.entry_date')->limit(3000)->get()->groupBy(fn (object $row): int => (int) $row->net_cents);

        $found = [];
        $wantedBy = [];
        foreach ($transactions as $transaction) {
            $day = $transaction->posted_on;
            $near = $rows->get($transaction->amount_cents, collect())->filter(fn (object $row): bool => substr((string) $row->entry_date, 0, 10) <= $day->addDays(self::AFTER)->toDateString());
            $check = $transaction->check_number === null ? null : $near->first(fn (object $row): bool => (int) $row->check_number === $transaction->check_number && (int) $row->account_id === $feed->ledger_account_id);
            // A numbered check that isn't this one is some other payment of the same amount.
            $near = $check !== null ? collect([$check]) : $near->filter(fn (object $row): bool => substr((string) $row->entry_date, 0, 10) >= $day->subDays(self::BEFORE)->toDateString()
                && ($row->check_number === null || $transaction->check_number === null))->values();
            $found[$transaction->id] = $near;
            foreach ($near as $row) {
                $wantedBy[$row->entry_id.':'.$row->account_id] = ($wantedBy[$row->entry_id.':'.$row->account_id] ?? 0) + 1;
            }
        }

        return array_map(function (Collection $near) use ($wantedBy): array {
            $only = $near->count() === 1 ? $near->first() : null;
            // Two bank lines that could both be the same entry: a person decides.
            $sure = $only !== null && $wantedBy[$only->entry_id.':'.$only->account_id] === 1;

            return ['match' => $sure ? self::present($only) : null, 'possible' => $near->count()];
        }, $found);
    }

    /**
     * Entries to pick from by hand: money going the same way around the same date, closest amount first. A search finds any entry.
     *
     * @return list<array<string, mixed>>
     */
    public static function candidates(BankTransaction $transaction, ?string $search): array
    {
        $query = self::open($transaction->feed);
        if (filled($search)) {
            $term = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $search).'%';
            $query->where(fn ($inner) => $inner->where('ledger_entries.memo', 'like', $term)->orWhere('ledger_entries.number', 'like', $term)->orWhere('customer_accounts.name', 'like', $term));
        } else {
            $query->where('ledger_entries.entry_date', '>=', $transaction->posted_on->subDays(90)->toDateString())
                ->where('ledger_entries.entry_date', '<', $transaction->posted_on->addDays(31)->toDateString());
        }
        $net = 'SUM(ledger_lines.debit_cents) - SUM(ledger_lines.credit_cents)';
        $rows = $query->havingRaw($net.(filled($search) ? ' <> 0' : ($transaction->amount_cents > 0 ? ' > 0' : ' < 0')))->orderByDesc('ledger_entries.entry_date')->limit(500)->get();
        $day = $transaction->posted_on;

        return $rows->sortBy(fn (object $row): array => [
            (int) $row->net_cents === $transaction->amount_cents ? 0 : 1,
            ((int) $row->net_cents > 0) === ($transaction->amount_cents > 0) ? 0 : 1,
            abs($day->diffInDays(CarbonImmutable::parse($row->entry_date))),
        ])->take(40)->map(fn (object $row): array => self::present($row))->values()->all();
    }

    /** @return array<string, mixed> */
    private static function present(object $row): array
    {
        return [
            'entry_id' => (int) $row->entry_id, 'account_id' => (int) $row->account_id, 'date' => substr((string) $row->entry_date, 0, 10),
            'source_type' => $row->source_type, 'number' => Phrases::book($row->number, in_array($row->source_type, LedgerEntry::MANUAL, true)),
            'memo' => Phrases::book($row->memo, in_array($row->source_type, LedgerEntry::MANUAL, true)), 'customer' => $row->customer,
            'account' => ['id' => (int) $row->account_id, 'name' => $row->account_name, 'number' => $row->account_number], 'amount_cents' => (int) $row->net_cents,
        ];
    }

    /**
     * Sorts a transaction: the entries it matches plus the accounts the rest goes to must add up to its amount.
     *
     * @param  list<array{entry_id: int, account_id: int}>  $matches
     * @param  list<array{account_id: int, amount_cents: int, description: ?string}>  $splits  signed like the transaction: money in is positive
     */
    public static function sort(int $id, array $matches, array $splits, int $userId, ?string $note = null): BankTransaction
    {
        return DB::transaction(function () use ($id, $matches, $splits, $userId, $note): BankTransaction {
            $transaction = BankTransaction::query()->lockForUpdate()->findOrFail($id);
            abort_unless($transaction->status === 'review', 409, 'This transaction is already sorted. Undo it first.');
            $feed = $transaction->feed()->lockForUpdate()->firstOrFail();
            abort_if($feed->ledger_account_id === null, 409, 'Choose the account in the books for this bank account first.');

            $total = 0;
            $lines = [];
            $seen = [];
            foreach ($matches as $index => $match) {
                $row = self::open($feed)->where('ledger_entries.id', $match['entry_id'])->where('ledger_accounts.id', $match['account_id'])->first();
                if ($row === null || (int) $row->net_cents === 0 || isset($seen[$match['entry_id'].':'.$match['account_id']])) {
                    throw ValidationException::withMessages(["matches.{$index}" => 'One of the chosen entries is no longer available. Reload the page and choose again.']);
                }
                $seen[$match['entry_id'].':'.$match['account_id']] = true;
                $net = (int) $row->net_cents;
                $total += $net;
                BankMatch::query()->create([
                    'bank_transaction_id' => $transaction->id, 'source_type' => $row->source_type, 'source_id' => (int) ($row->source_id ?? $row->entry_id),
                    'ledger_account_id' => (int) $row->account_id, 'amount_cents' => $net,
                ]);
                if ((int) $row->account_id !== $feed->ledger_account_id) {
                    $lines[] = [(int) $row->account_id, $net, mb_substr((string) $row->memo, 0, 255) ?: null];
                }
            }
            foreach ($splits as $index => $split) {
                if ($split['account_id'] === $feed->ledger_account_id) {
                    throw ValidationException::withMessages(["splits.{$index}.account_id" => 'Choose an account other than the bank account itself.']);
                }
                $total += $split['amount_cents'];
                $lines[] = [$split['account_id'], $split['amount_cents'], $split['description']];
            }
            if ($total !== $transaction->amount_cents) {
                throw ValidationException::withMessages(['total' => 'What you chose adds up to '.self::dollars($total).', and the bank says '.self::dollars($transaction->amount_cents).'.']);
            }

            $transaction->forceFill([
                'status' => $matches !== [] ? 'matched' : 'added', 'category_account_id' => $matches === [] && count($splits) === 1 ? $splits[0]['account_id'] : null,
                'note' => $note, 'sorted_by' => $userId, 'sorted_at' => now(),
            ])->save();
            if ($lines !== []) {
                $entry = LedgerEntry::query()->create([
                    'source_type' => 'bank', 'source_id' => $transaction->id, 'entry_date' => $transaction->posted_on->toDateString(),
                    'memo' => mb_substr($transaction->description.($note ? ': '.$note : ''), 0, 500), 'created_by' => $userId,
                ]);
                $bank = array_sum(array_column($lines, 1));
                $rows = $bank === 0 ? [] : [self::line($feed->ledger_account_id, $bank, null)];
                foreach ($lines as [$account, $cents, $description]) {
                    $rows[] = self::line($account, -$cents, $description);
                }
                LedgerPosting::rewriteLines($entry, $rows);
            }

            return $transaction;
        });
    }

    /** @return array{account: int, debit: int, credit: int, description: ?string} */
    private static function line(int $account, int $cents, ?string $description): array
    {
        return ['account' => $account, 'debit' => max(0, $cents), 'credit' => max(0, -$cents), 'description' => $description];
    }

    /** Puts a transaction back in review: its own entry leaves the books and what it matched is free again. */
    public static function undo(BankTransaction $transaction, ?string $why = null): void
    {
        DB::transaction(function () use ($transaction, $why): void {
            $transaction->matches()->delete();
            LedgerPosting::remove('bank', $transaction->id);
            $change = $transaction->bank_change ?? [];
            if ($change['removed'] ?? false) {
                $transaction->delete();

                return;
            }
            // What the bank changed meanwhile applies now that the books no longer depend on the old figures.
            $transaction->fill(array_intersect_key($change, array_flip(['posted_on', 'amount_cents', 'description'])));
            $transaction->forceFill(['status' => 'review', 'category_account_id' => null, 'bank_change' => null, 'note' => $why, 'sorted_by' => null, 'sorted_at' => null])->save();
        });
    }

    /**
     * After an entry was rewritten or removed: transactions matched to it go back to review unless it
     * still has the same amount on the same account.
     */
    public static function recheck(string $sourceType, int $sourceId): void
    {
        foreach (BankMatch::query()->where('source_type', $sourceType)->where('source_id', $sourceId)->get() as $match) {
            $net = DB::table('ledger_lines')->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')
                ->where('ledger_entries.source_type', $sourceType)
                ->where(fn ($query) => $query->where('ledger_entries.source_id', $sourceId)->orWhere(fn ($own) => $own->whereNull('ledger_entries.source_id')->where('ledger_entries.id', $sourceId)))
                ->where('ledger_lines.ledger_account_id', $match->ledger_account_id)
                ->selectRaw('COALESCE(SUM(ledger_lines.debit_cents), 0) - COALESCE(SUM(ledger_lines.credit_cents), 0) as net')->value('net');
            $transaction = (int) $net === $match->amount_cents ? null : BankTransaction::query()->find($match->bank_transaction_id);
            if ($transaction !== null) {
                self::undo($transaction, 'What this was matched to has changed or is gone. Please sort it again.');
            }
        }
    }

    /** After every record was posted again. */
    public static function recheckAll(): void
    {
        BankMatch::query()->whereIn('source_type', LedgerEntry::AUTOMATIC)->get(['source_type', 'source_id'])->unique(fn (BankMatch $match): string => $match->source_type.':'.$match->source_id)
            ->each(fn (BankMatch $match) => self::recheck($match->source_type, $match->source_id));
    }

    private static function dollars(int $cents): string
    {
        return ($cents < 0 ? '-$' : '$').number_format(abs($cents) / 100, 2);
    }
}
