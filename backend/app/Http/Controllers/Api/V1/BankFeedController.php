<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\BankConnection;
use App\Models\BankFeed;
use App\Models\BankLinkSession;
use App\Models\LedgerAccount;
use App\Support\Bank\BankCsv;
use App\Support\Bank\BankSync;
use App\Support\Bank\Plaid;
use App\Support\Bank\PlaidError;
use App\Support\BusinessDay;
use App\Support\Ledger\LedgerReports;
use App\Support\Permissions;
use App\Support\Phrases;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Where bank transactions come from: banks connected through Plaid and uploaded statement files.
 * Reading needs accounting.view; choosing accounts, refreshing and uploading need accounting.manage;
 * connecting, signing in again and disconnecting a bank are for administrators.
 */
class BankFeedController extends Controller
{
    private const TYPES = ['bank', 'cash', 'credit_card'];

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $feeds = BankFeed::query()->with(['connection', 'account'])
            ->withCount(['transactions as review_count' => fn ($query) => $query->where('status', 'review'), 'transactions as sorted_count' => fn ($query) => $query->whereIn('status', ['matched', 'added'])])
            ->withMax('transactions as last_transaction_on', 'posted_on')->orderBy('id')->get();
        $books = LedgerReports::netByAccount(null, BusinessDay::date());
        $taken = $feeds->whereNotNull('bank_connection_id')->pluck('ledger_account_id')->filter()->all();

        return response()->json([
            'data' => $feeds->map(fn (BankFeed $feed): array => [
                'id' => $feed->id, 'name' => $feed->name, 'mask' => $feed->mask, 'kind' => $feed->kind, 'connection_id' => $feed->bank_connection_id,
                'account' => $feed->account ? ['id' => $feed->account->id, 'name' => $feed->account->name, 'number' => $feed->account->number] : null,
                'start_date' => $feed->start_date?->toDateString(),
                'bank_balance_cents' => $feed->balance_cents, 'balance_at' => $feed->balance_at?->toIso8601String(),
                'book_balance_cents' => $feed->ledger_account_id ? ($books[$feed->ledger_account_id] ?? 0) : null,
                'review_count' => $feed->review_count, 'sorted_count' => $feed->sorted_count,
                'last_transaction_on' => $feed->last_transaction_on ? substr((string) $feed->last_transaction_on, 0, 10) : null,
            ])->all(),
            'meta' => [
                'connections' => BankConnection::query()->orderBy('id')->get()->map(fn (BankConnection $connection): array => $this->presentConnection($connection))->all(),
                'accounts' => LedgerReports::accounts()->whereIn('type', self::TYPES)->where('active', true)->map(fn (LedgerAccount $account): array => [
                    'id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type, 'connected' => in_array($account->id, $taken, true),
                ])->values()->all(),
                'plaid_ready' => Plaid::enabled(), 'plaid_test_mode' => Plaid::enabled() && Plaid::sandbox(),
                'can_connect' => $request->user()->role === UserRole::Admin,
            ],
        ]);
    }

    /** Starts a bank sign-in on Plaid's page, or signs in again to a connected bank. */
    public function link(Request $request): JsonResponse
    {
        $this->requireAdmin($request);
        $input = $request->validate(['connection_id' => ['nullable', 'integer', 'exists:bank_connections,id']]);
        abort_unless(Plaid::enabled(), 409, 'Connect Plaid on the Add-ons page first.');
        $connection = isset($input['connection_id']) ? BankConnection::query()->findOrFail($input['connection_id']) : null;
        $link = $this->plaid(fn () => Plaid::startLink($request->user()->id, $connection?->access_token));
        BankLinkSession::query()->create([
            'link_token' => $link['link_token'], 'bank_connection_id' => $connection?->id, 'created_by' => $request->user()->id,
            'expires_at' => $link['expires_at'] ? CarbonImmutable::parse($link['expires_at']) : now()->addMinutes(30),
        ]);

        return response()->json(['data' => ['url' => $link['url']]], 201);
    }

    /** Picks up what the person did on Plaid's page. */
    public function finishLink(Request $request): JsonResponse
    {
        $this->requireAdmin($request);
        $done = $this->plaid(fn () => BankSync::finishLinks($request->user()->id));
        if ($done['connected'] > 0) {
            Log::info('Bank connected', ['by' => $request->user()->id, 'count' => $done['connected']]);
        }

        return response()->json(['data' => $done]);
    }

    public function sync(int $connection): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = BankConnection::query()->findOrFail($connection);

        return response()->json(['data' => $this->plaid(fn () => BankSync::sync($record, 4))]);
    }

    /** Ends the connection at Plaid, which also ends its monthly charge. Transactions already here stay. */
    public function disconnect(Request $request, int $connection): Response
    {
        $this->requireAdmin($request);
        $request->validate(['confirmation' => ['required', 'in:DELETE']], ['confirmation.in' => 'Type DELETE to confirm.']);
        $record = BankConnection::query()->findOrFail($connection);
        try {
            Plaid::call('/item/remove', ['access_token' => $record->access_token]);
        } catch (PlaidError $error) {
            // Forgetting the token now would leave the connection open, and billed, with no way to end it.
            if (! $error->gone()) {
                throw ValidationException::withMessages(['connection' => 'Plaid didn\'t confirm that the connection ended, so it\'s still here. '.$error->plain()]);
            }
        }
        DB::transaction(function () use ($record): void {
            foreach ($record->feeds()->get() as $feed) {
                if ($feed->ledger_account_id === null) {
                    $feed->delete();

                    continue;
                }
                $feed->transactions()->update(['stale' => true]);
                $feed->forceFill(['bank_connection_id' => null, 'external_id' => null, 'balance_cents' => null, 'balance_at' => null])->save();
            }
            $record->delete();
        });
        Log::info('Bank disconnected', ['by' => $request->user()->id, 'connection' => $connection]);

        return response()->noContent();
    }

    /** Chooses the account in the books for a connected bank account, and the first day to bring in. */
    public function update(Request $request, int $feed): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $input = $request->validate([
            'ledger_account_id' => ['present', 'nullable', 'integer'],
            'start_date' => ['required_with:ledger_account_id', 'nullable', 'date_format:Y-m-d', 'after_or_equal:1990-01-01', 'before_or_equal:today'],
        ], ['start_date.required_with' => 'Choose the first day to bring in.', 'start_date.before_or_equal' => 'The first day can\'t be in the future.']);
        $record = DB::transaction(function () use ($input, $feed): BankFeed {
            $record = BankFeed::query()->lockForUpdate()->findOrFail($feed);
            abort_if($record->bank_connection_id === null, 409, 'This account isn\'t connected to a bank.');
            $account = $input['ledger_account_id'] === null ? null : (int) $input['ledger_account_id'];
            if ($record->ledger_account_id !== null && $record->ledger_account_id !== $account) {
                abort_if($record->transactions()->whereIn('status', ['matched', 'added'])->exists(), 409, 'Transactions of this bank account are already in the books. Undo them first.');
                if ($account === null) {
                    $record->transactions()->delete();
                    $record->forceFill(['ledger_account_id' => null, 'start_date' => null])->save();

                    return $record;
                }
            }
            if ($account === null) {
                return $record;
            }
            $types = $record->kind === 'credit_card' ? ['credit_card'] : ['bank', 'cash'];
            if (! LedgerAccount::query()->whereKey($account)->where('active', true)->whereIn('type', $types)->exists()) {
                throw ValidationException::withMessages(['ledger_account_id' => $record->kind === 'credit_card' ? 'Choose an active credit card account.' : 'Choose an active bank or cash account.']);
            }
            $start = $input['start_date'];
            $other = BankFeed::query()->where('ledger_account_id', $account)->whereKeyNot($record->id)->lockForUpdate()->first();
            if ($other?->bank_connection_id !== null) {
                throw ValidationException::withMessages(['ledger_account_id' => 'Another bank account already feeds that one.']);
            }
            if ($other !== null) {
                // The same account came from files or an earlier connection: carry on from its transactions.
                $other->transactions()->update(['stale' => true]);
                $record->transactions()->delete();
                $other->transactions()->update(['bank_feed_id' => $record->id]);
                $other->delete();
            }
            $record->forceFill(['ledger_account_id' => $account, 'start_date' => $start])->save();
            $record->transactions()->where('status', 'review')->where('posted_on', '<', $start)->delete();
            // Ask Plaid for everything again, so older transactions of this account arrive too.
            $record->connection->forceFill(['cursor' => null, 'loop_cursor' => null])->save();

            return $record;
        });

        return response()->json(['data' => ['id' => $record->id, 'connection_id' => $record->bank_connection_id]]);
    }

    /** Brings in a statement file for an account that isn't connected to a bank. */
    public function import(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $input = $request->validate([
            'ledger_account_id' => ['required', 'integer', Rule::exists('ledger_accounts', 'id')->where('active', true)->whereIn('type', self::TYPES)],
            'file' => ['required', 'file', 'max:2048', 'mimes:csv,txt'],
            'money_out' => ['required', Rule::in(['minus', 'plus'])],
        ], ['ledger_account_id.exists' => 'Choose an active bank, cash or credit card account.', 'file.mimes' => 'Choose a CSV file.', 'file.max' => 'The file can be up to 2 MB.']);
        $read = BankCsv::read($request->file('file')->getRealPath(), $input['money_out'] === 'plus');
        $result = DB::transaction(function () use ($input, $read): array {
            $account = LedgerAccount::query()->lockForUpdate()->findOrFail($input['ledger_account_id']);
            $feed = BankFeed::query()->firstOrNew(['ledger_account_id' => $account->id]);
            abort_if($feed->bank_connection_id !== null, 409, 'This account is connected to the bank, so its transactions arrive by themselves.');
            $feed->fill(['name' => $feed->name ?? $account->name, 'kind' => $account->type === 'credit_card' ? 'credit_card' : 'bank'])->save();
            $added = 0;
            foreach ($read['rows'] as $row) {
                $added += BankSync::store($feed, $row) ? 1 : 0;
            }

            return ['feed_id' => $feed->id, 'added' => $added, 'already_here' => count($read['rows']) - $added];
        });

        return response()->json(['data' => $result + ['skipped' => count($read['skipped'])]], 201);
    }

    /** @return array<string, mixed> */
    private function presentConnection(BankConnection $connection): array
    {
        return [
            'id' => $connection->id, 'name' => $connection->institution_name, 'status' => $connection->status, 'problem' => Phrases::error($connection->problem),
            'synced_at' => $connection->synced_at?->toIso8601String(),
        ];
    }

    /**
     * @template T
     *
     * @param  callable(): T  $work
     * @return T
     */
    private function plaid(callable $work): mixed
    {
        try {
            return $work();
        } catch (PlaidError $error) {
            throw ValidationException::withMessages(['plaid' => $error->plain()]);
        }
    }

    private function requireAdmin(Request $request): void
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);
    }
}
