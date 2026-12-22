<?php

namespace App\Support\Bank;

use App\Enums\UserRole;
use App\Models\BankConnection;
use App\Models\BankFeed;
use App\Models\BankLinkSession;
use App\Models\BankTransaction;
use App\Models\CrmNotification;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/** Brings accounts and posted transactions in from Plaid. Pending ones are left out until the bank posts them. */
final class BankSync
{
    private const PAGE = 500;

    /**
     * Picks up the results of sign-ins finished on Plaid's page.
     *
     * @return array{connected: int, repaired: int, waiting: int}
     */
    public static function finishLinks(?int $userId = null): array
    {
        $done = ['connected' => 0, 'repaired' => 0, 'waiting' => 0];
        $sessions = BankLinkSession::query()->when($userId, fn ($query) => $query->where('created_by', $userId))->orderBy('id')->limit(10)->get();
        foreach ($sessions as $session) {
            // The page and the scheduled job may look at the same time: a sign-in is picked up once.
            Cache::lock('bank-link:'.$session->id, 60)->get(function () use ($session, &$done): void {
                if ($session->fresh() !== null) {
                    self::finishLink($session, $done);
                }
            });
        }

        return $done;
    }

    /** @param array{connected: int, repaired: int, waiting: int} $done */
    private static function finishLink(BankLinkSession $session, array &$done): void
    {
        try {
            $answer = Plaid::call('/link/token/get', ['link_token' => $session->link_token]);
        } catch (PlaidError $error) {
            // Plaid forgets old sign-ins; one that was never finished has nothing to pick up.
            if ($error->plaidCode === 'INVALID_LINK_TOKEN' || $session->created_at->lt(now()->subDay())) {
                $session->delete();

                return;
            }
            throw $error;
        }
        $results = [];
        $finished = false;
        foreach ((array) ($answer['link_sessions'] ?? []) as $attempt) {
            $finished = $finished || filled($attempt['finished_at'] ?? null);
            foreach ((array) ($attempt['results']['item_add_results'] ?? []) as $result) {
                if (filled($result['public_token'] ?? null)) {
                    $results[(string) $result['public_token']] = $result;
                }
            }
        }
        if ($session->bank_connection_id !== null) {
            if ($finished) {
                $connection = BankConnection::query()->findOrFail($session->bank_connection_id);
                try {
                    self::refreshAccounts($connection);
                    $connection->forceFill(['status' => 'active', 'problem' => null])->save();
                    $done['repaired']++;
                } catch (PlaidError $error) {
                    self::fail($connection, $error, notify: false);
                }
                $session->delete();
            } else {
                $done['waiting']++;
            }

            return;
        }
        foreach ($results as $token => $result) {
            $item = Plaid::call('/item/public_token/exchange', ['public_token' => $token]);
            $connection = BankConnection::query()->firstOrNew(['item_id' => (string) $item['item_id']]);
            $connection->forceFill([
                'access_token' => (string) $item['access_token'],
                'institution_name' => mb_substr((string) ($result['institution']['name'] ?? 'Bank'), 0, 150),
                'status' => 'active', 'problem' => null, 'created_by' => $connection->created_by ?? $session->created_by,
            ])->save();
            self::storeAccounts($connection, (array) ($result['accounts'] ?? []));
            $done['connected']++;
        }
        if ($results !== [] || $finished || ($session->expires_at?->lt(now()->subHours(6)) ?? false)) {
            $session->delete();
        } else {
            $done['waiting']++;
        }
    }

    public static function refreshAccounts(BankConnection $connection): void
    {
        $answer = Plaid::call('/accounts/get', ['access_token' => $connection->access_token]);
        self::storeAccounts($connection, (array) ($answer['accounts'] ?? []));
    }

    /** @param array<int, array<string, mixed>> $accounts */
    private static function storeAccounts(BankConnection $connection, array $accounts): void
    {
        foreach ($accounts as $account) {
            // Plaid's sign-in result calls it "id"; its other answers "account_id".
            $id = (string) ($account['account_id'] ?? $account['id'] ?? '');
            $type = (string) ($account['type'] ?? '');
            if ($id === '' || ! in_array($type, ['depository', 'credit'], true)) {
                continue;
            }
            $feed = BankFeed::query()->firstOrNew(['bank_connection_id' => $connection->id, 'external_id' => $id]);
            $feed->fill(['name' => mb_substr((string) ($account['name'] ?? 'Account'), 0, 150), 'mask' => filled($account['mask'] ?? null) ? mb_substr((string) $account['mask'], 0, 10) : null,
                'kind' => $type === 'credit' ? 'credit_card' : 'bank']);
            $balance = $account['balances']['current'] ?? null;
            if (is_numeric($balance)) {
                $feed->fill(['balance_cents' => ($type === 'credit' ? -1 : 1) * (int) round($balance * 100), 'balance_at' => now()]);
            }
            $feed->save();
        }
    }

    /**
     * Brings in what changed since the last sync, page by page, for at most $seconds. Each finished page is
     * kept, so a long first sync carries on where it stopped.
     *
     * @return array{added: int, more: bool, ready: bool}
     */
    public static function sync(BankConnection $connection, float $seconds = 5): array
    {
        $lock = Cache::lock('bank-sync:'.$connection->id, 120);
        if (! $lock->get()) {
            return ['added' => 0, 'more' => true, 'ready' => true];
        }
        try {
            return self::run($connection->refresh(), $seconds);
        } catch (PlaidError $error) {
            self::fail($connection, $error);
            throw $error;
        } finally {
            $lock->release();
        }
    }

    /** @return array{added: int, more: bool, ready: bool} */
    private static function run(BankConnection $connection, float $seconds): array
    {
        $feeds = $connection->feeds()->whereNotNull('ledger_account_id')->get()->keyBy('external_id');
        if ($feeds->isEmpty()) {
            return ['added' => 0, 'more' => false, 'ready' => true];
        }
        $stop = microtime(true) + $seconds;
        $added = 0;
        $restarted = false;
        do {
            try {
                $page = Plaid::call('/transactions/sync', array_filter(['access_token' => $connection->access_token, 'cursor' => $connection->cursor, 'count' => self::PAGE], fn ($value): bool => $value !== null && $value !== ''));
            } catch (PlaidError $error) {
                // The bank sent changes while pages were being read: Plaid asks to start this run again.
                if ($error->plaidCode === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' && ! $restarted) {
                    $restarted = true;
                    $connection->forceFill(['cursor' => $connection->loop_cursor])->save();
                    $more = true;

                    continue;
                }
                throw $error;
            }
            $more = (bool) ($page['has_more'] ?? false);
            $ready = ($page['transactions_update_status'] ?? '') !== 'NOT_READY';
            DB::transaction(function () use ($connection, $feeds, $page, $more, &$added): void {
                self::storeAccounts($connection, (array) ($page['accounts'] ?? []));
                foreach ([...(array) ($page['added'] ?? []), ...(array) ($page['modified'] ?? [])] as $row) {
                    $feed = $feeds->get((string) ($row['account_id'] ?? ''));
                    $values = $feed === null ? null : self::values($row);
                    if ($values !== null && $feed->start_date !== null && $values['posted_on'] >= $feed->start_date->toDateString()) {
                        $added += self::store($feed, $values) ? 1 : 0;
                    }
                }
                foreach ((array) ($page['removed'] ?? []) as $row) {
                    self::removed($feeds->pluck('id')->all(), (string) ($row['transaction_id'] ?? ''));
                }
                $next = (string) ($page['next_cursor'] ?? '');
                $connection->cursor = $next !== '' ? $next : $connection->cursor;
                if (! $more) {
                    $connection->loop_cursor = $connection->cursor;
                }
                $connection->forceFill(['status' => 'active', 'problem' => null, 'synced_at' => now()])->save();
            });
        } while ($more && microtime(true) < $stop);

        return ['added' => $added, 'more' => $more, 'ready' => $ready ?? true];
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>|null null for pending and foreign-currency transactions
     */
    private static function values(array $row): ?array
    {
        if (($row['pending'] ?? false) || ! is_numeric($row['amount'] ?? null) || ($row['iso_currency_code'] ?? 'USD') !== 'USD' || blank($row['transaction_id'] ?? null) || blank($row['date'] ?? null)) {
            return null;
        }
        // Plaid counts money leaving the account as positive; here money in is positive.
        $cents = -(int) round($row['amount'] * 100);
        if ($cents === 0) {
            return null;
        }
        $description = trim((string) (($row['merchant_name'] ?? null) ?: ($row['name'] ?? ''))) ?: 'Bank transaction';
        $check = (string) ($row['check_number'] ?? '');

        return [
            'external_id' => (string) $row['transaction_id'], 'posted_on' => (string) $row['date'], 'amount_cents' => $cents,
            'description' => mb_substr($description, 0, 255), 'merchant_key' => self::merchantKey($description),
            'category' => filled($row['personal_finance_category']['primary'] ?? null) ? mb_substr(ucfirst(mb_strtolower(str_replace('_', ' ', $row['personal_finance_category']['primary']))), 0, 80) : null,
            'check_number' => ctype_digit($check) && strlen(ltrim($check, '0')) <= 9 ? (int) $check : null,
        ];
    }

    /**
     * Saves one bank transaction. True when it is new. Something already sorted keeps its amounts, and
     * the bank's change is shown on it instead, because the books were written with the old ones.
     *
     * @param  array<string, mixed>  $values
     */
    public static function store(BankFeed $feed, array $values): bool
    {
        $record = $feed->transactions()->where('external_id', $values['external_id'])->first();
        if ($record === null) {
            // The same transaction from an earlier connection or statement file.
            $record = $feed->transactions()->where('stale', true)->where('posted_on', CarbonImmutable::parse($values['posted_on']))->where('amount_cents', $values['amount_cents'])->orderBy('id')->first();
            if ($record !== null) {
                $record->forceFill(['external_id' => $values['external_id'], 'stale' => false])->save();

                return false;
            }
            $feed->transactions()->create($values);

            return true;
        }
        if (! $record->isSorted()) {
            $record->fill($values)->save();

            return false;
        }
        $changed = $record->amount_cents !== $values['amount_cents'] || $record->posted_on->toDateString() !== $values['posted_on'];
        $record->forceFill(['bank_change' => $changed ? array_intersect_key($values, array_flip(['posted_on', 'amount_cents', 'description'])) : null])->save();

        return false;
    }

    /** @param list<int> $feeds */
    private static function removed(array $feeds, string $externalId): void
    {
        $record = BankTransaction::query()->whereIn('bank_feed_id', $feeds)->where('external_id', $externalId)->first();
        if ($record?->isSorted()) {
            $record->forceFill(['bank_change' => ['removed' => true]])->save();
        } else {
            $record?->delete();
        }
    }

    /** "SHELL OIL 5744221 TAMPA" and "Shell Oil #812 Tampa" are the same merchant. */
    public static function merchantKey(string $description): string
    {
        $key = trim((string) preg_replace('/[^\pL]+/u', ' ', mb_strtolower((string) preg_replace('/\S*\d\S*/u', ' ', $description))));

        return mb_substr($key !== '' ? $key : mb_strtolower(trim($description)), 0, 80);
    }

    private static function fail(BankConnection $connection, PlaidError $error, bool $notify = true): void
    {
        $signIn = $error->needsSignIn();
        $tell = $notify && ($signIn || $error->gone()) && $connection->status === 'active';
        // A passing outage keeps the connection as it was.
        $connection->forceFill(['status' => $signIn ? 'needs_login' : ($error->gone() ? 'error' : $connection->status), 'problem' => $error->plain()])->save();
        if ($tell) {
            $admins = User::query()->where('role', UserRole::Admin)->whereNull('disabled_at')->pluck('id');
            CrmNotification::send($admins, null, 'integration', ($connection->institution_name ?? 'A bank').' stopped sending transactions', $error->plain(), '/admin/accounting/bank');
        }
    }
}
