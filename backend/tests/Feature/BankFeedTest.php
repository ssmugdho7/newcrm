<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\BankConnection;
use App\Models\BankFeed;
use App\Models\BankTransaction;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\LedgerEntry;
use App\Models\User;
use App\Support\Bank\BankCsv;
use App\Support\Bank\BankSync;
use App\Support\Bank\Plaid;
use App\Support\Ledger\LedgerPosting;
use App\Support\Ledger\LedgerReports;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as Outgoing;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/** Bank feeds: statement files, Plaid connections, and sorting transactions into the books. */
class BankFeedTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/accounting';

    private User $admin;

    private User $keeper;

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow('2026-12-20 10:00:00');
        $this->travelTo('2026-12-20 10:00:00');
        Http::preventStrayRequests();
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->keeper = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::ACCOUNTING_MANAGE]]);
        $this->as($this->admin);
    }

    public function test_only_the_right_people_see_sort_and_connect(): void
    {
        $bank = $this->account('Checking', 'bank');
        $feed = $this->upload($bank, "Date,Description,Amount\n12/01/2026,Shell,-40.00\n")->json('data.feed_id');
        $row = BankTransaction::query()->value('id');
        $connection = $this->connection();
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::ACCOUNTING_VIEW]]);
        foreach ([$customer, $sales] as $user) {
            $this->as($user);
            $this->getJson(self::API.'/bank')->assertForbidden();
            $this->getJson(self::API."/bank/transactions?feed={$feed}")->assertForbidden();
            $this->getJson(self::API."/bank/transactions/{$row}")->assertForbidden();
        }
        $this->as($viewer);
        $this->getJson(self::API.'/bank')->assertOk()->assertJsonPath('meta.can_connect', false);
        $this->getJson(self::API."/bank/transactions?feed={$feed}")->assertOk();
        $this->getJson(self::API."/bank/transactions/{$row}")->assertOk();
        $this->postJson(self::API."/bank/transactions/{$row}/sort", [])->assertForbidden();
        $this->postJson(self::API.'/bank/transactions/confirm', [])->assertForbidden();
        $this->postJson(self::API."/bank/transactions/{$row}/exclude")->assertForbidden();
        $this->postJson(self::API."/bank/transactions/{$row}/undo")->assertForbidden();
        $this->postJson(self::API.'/bank/import', [])->assertForbidden();
        $this->patchJson(self::API."/bank/feeds/{$feed}", [])->assertForbidden();
        $this->postJson(self::API."/bank/connections/{$connection->id}/sync")->assertForbidden();
        foreach ([$viewer, $this->keeper] as $user) {
            $this->as($user);
            $this->postJson(self::API.'/bank/link')->assertForbidden();
            $this->postJson(self::API.'/bank/link/finish')->assertForbidden();
            $this->deleteJson(self::API."/bank/connections/{$connection->id}", ['confirmation' => 'DELETE'])->assertForbidden();
        }
        // The token never leaves the server, and isn't readable in the database.
        $this->as($this->admin);
        $this->assertStringNotContainsString('access-secret', $this->getJson(self::API.'/bank')->getContent());
        $this->assertStringNotContainsString('access-secret', (string) DB::table('bank_connections')->value('access_token'));
    }

    public function test_a_statement_file_comes_in_once_and_common_bank_formats_are_understood(): void
    {
        $bank = $this->account('Checking', 'bank');
        $chase = "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,12/03/2026,\"HOME DEPOT, TAMPA\",-120.55,DEBIT_CARD,900.00,\nCREDIT,12/02/2026,Zelle from Rivera,\"1,500.00\",ACH,1020.55,\nCHECK,12/01/2026,CHECK 1001,-250.00,CHECK_PAID,10,1001\nDEBIT,12/03/2026,Coffee,-4.00,X,1,\nDEBIT,12/03/2026,Coffee,-4.00,X,1,\n";
        $this->upload($bank, $chase)->assertCreated()->assertJsonPath('data.added', 5)->assertJsonPath('data.already_here', 0);
        // The same file again, or a longer one that overlaps, adds only what is new.
        $this->upload($bank, $chase)->assertCreated()->assertJsonPath('data.added', 0)->assertJsonPath('data.already_here', 5);
        $this->upload($bank, $chase."DEBIT,12/04/2026,Coffee,-4.00,X,1,\n")->assertJsonPath('data.added', 1);
        $this->assertSame([-12055, 1001], [BankTransaction::query()->where('description', 'like', 'HOME%')->value('amount_cents'), BankTransaction::query()->where('amount_cents', -25000)->value('check_number')]);

        $read = fn (string $csv, bool $flip = false): array => array_map(fn (array $row): array => [$row['posted_on'], $row['amount_cents'], $row['description']], $this->csv($csv, $flip)['rows']);
        // Bank of America puts a summary above the headings.
        $this->assertSame([['2026-12-02', -1000, 'Fee']], $read("Description,,Summary Amt.\nBeginning balance,,\"5,000.00\"\n\nDate,Description,Amount,Running Bal.\n12/01/2026,Beginning balance,,\"5,000.00\"\n12/02/2026,Fee,-10.00,\"4,990.00\"\n"));
        // Capital One uses two columns, Wells Fargo has no headings, American Express shows charges as positive.
        $this->assertSame([['2026-12-02', -1299, 'Lunch'], ['2026-12-03', 5000, 'Refund']], $read("Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-12-01,2026-12-02,1234,Lunch,Food,12.99,\n2026-12-01,2026-12-03,1234,Refund,Food,,50.00\n"));
        $this->assertSame([['2026-12-05', -777, 'Gas']], $read("\"12/05/2026\",\"-7.77\",\"*\",\"\",\"Gas\"\n"));
        $this->assertSame([['2026-12-05', -4500, 'Tools']], $read("Date,Description,Amount\n12/05/2026,Tools,45.00\n", true));
        $this->assertSame([['2026-12-05', -4500, 'Tools']], $read("Date;Description;Amount\n12/05/26;Tools;($45.00)\n"));

        // Amounts without signs take their direction from the type column, whatever is chosen on the form.
        $unsigned = "Account Number,Transaction Description,Transaction Date,Transaction Type,Transaction Amount,Balance\n1234,Lumber,12/01/26,Debit,55.10,100\n1234,Zelle in,12/02/26,Credit,200.00,300\n";
        $this->assertSame([['2026-12-01', -5510, 'Lumber'], ['2026-12-02', 20000, 'Zelle in']], $read($unsigned));
        $this->assertSame([['2026-12-01', -5510, 'Lumber'], ['2026-12-02', 20000, 'Zelle in']], $read($unsigned, true));
        // With signs, the signs decide: a returned debit stays money in.
        $this->assertSame([['2026-12-01', -5510, 'Lumber'], ['2026-12-02', 5510, 'Returned']], $read("Date,Transaction Type,Description,Amount\n12/01/2026,Debit,Lumber,-55.10\n12/02/2026,Debit,Returned,55.10\n"));
        // A card whose type column names no direction still follows the form.
        $this->assertSame([['2026-12-05', -4500, 'Tools']], $read("Date,Description,Type,Amount\n12/05/2026,Tools,Sale,45.00\n", true));

        $this->upload($bank, "Name,Phone\nAnn,555\n")->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->upload($this->account('Rent', 'expenses'), $chase)->assertUnprocessable()->assertJsonValidationErrors('ledger_account_id');
        $this->getJson(self::API.'/bank')->assertOk()->assertJsonPath('data.0.review_count', 6)->assertJsonPath('data.0.last_transaction_on', '2026-12-04');
        $this->deleteJson(self::API."/accounts/{$bank}")->assertConflict();
    }

    public function test_a_transaction_added_to_an_account_posts_once_and_the_merchant_is_remembered(): void
    {
        $bank = $this->account('Checking', 'bank');
        $fuel = $this->account('Fuel', 'expenses');
        $feed = $this->upload($bank, "Date,Description,Amount\n12/01/2026,SHELL OIL 57442 TAMPA,-40.00\n12/08/2026,Shell Oil #812 Tampa,-35.50\n12/09/2026,Shell Oil Tampa refund 9,5.00\n")->json('data.feed_id');
        [$first, $second, $refund] = BankTransaction::query()->orderBy('id')->pluck('id')->all();
        $this->as($this->keeper);

        $this->postJson(self::API."/bank/transactions/{$first}/sort", ['splits' => [['account_id' => $fuel, 'amount_cents' => -3900]]])->assertUnprocessable()->assertJsonValidationErrors('total');
        $this->postJson(self::API."/bank/transactions/{$first}/sort", ['splits' => [['account_id' => $bank, 'amount_cents' => -4000]]])->assertUnprocessable();
        $this->postJson(self::API."/bank/transactions/{$first}/sort", [])->assertUnprocessable();
        $entry = $this->postJson(self::API."/bank/transactions/{$first}/sort", ['splits' => [['account_id' => $fuel, 'amount_cents' => -4000]], 'note' => 'Van'])->assertOk()
            ->assertJsonPath('data.status', 'added')->assertJsonPath('data.posted_to.0.name', 'Fuel')->json('data.entry_id');
        $this->assertSame([[$bank, 0, 4000], [$fuel, 4000, 0]], $this->lines($entry));
        $this->postJson(self::API."/bank/transactions/{$first}/sort", ['splits' => [['account_id' => $fuel, 'amount_cents' => -4000]]])->assertConflict();
        $this->getJson(self::API."/entries/{$entry}")->assertOk()->assertJsonPath('data.link', ['kind' => 'bank', 'id' => $first])->assertJsonPath('data.manual', false);
        $this->deleteJson(self::API."/entries/{$entry}")->assertConflict();
        $this->getJson(self::API.'/entries?source=bank')->assertOk()->assertJsonPath('meta.total', 1);

        // Same merchant, same direction: Fuel is suggested. Money coming back isn't assumed to be the same.
        $rows = collect($this->getJson(self::API."/bank/transactions?feed={$feed}")->assertOk()->assertJsonPath('meta.total', 2)->json('data'))->keyBy('id');
        $this->assertSame([$fuel, null], [$rows[$second]['suggested_account_id'], $rows[$refund]['suggested_account_id']]);

        // Undo takes it out of the books; leaving out never posts.
        $this->postJson(self::API."/bank/transactions/{$first}/undo")->assertOk();
        $this->assertNull(LedgerEntry::query()->find($entry));
        $this->postJson(self::API."/bank/transactions/{$first}/undo")->assertConflict();
        $this->postJson(self::API."/bank/transactions/{$first}/exclude")->assertOk();
        $this->postJson(self::API."/bank/transactions/{$first}/sort", ['splits' => [['account_id' => $fuel, 'amount_cents' => -4000]]])->assertConflict();
        $this->assertSame(0, LedgerEntry::query()->where('source_type', 'bank')->count());
        $this->getJson(self::API."/bank/transactions?feed={$feed}&view=excluded")->assertJsonPath('meta.total', 1);
        // The same file doesn't bring a left-out transaction back.
        $this->upload($bank, "Date,Description,Amount\n12/01/2026,SHELL OIL 57442 TAMPA,-40.00\n")->assertJsonPath('data.added', 0);
        $this->getJson(self::API."/bank/transactions?feed={$feed}&q=35.50")->assertJsonPath('meta.total', 1);
    }

    public function test_matching_an_entry_on_the_bank_account_posts_nothing_and_a_check_is_found_by_its_number(): void
    {
        $bank = $this->account('Checking', 'bank');
        $rent = $this->account('Rent', 'expenses');
        foreach ([1001, 1002] as $number) {
            $this->postJson(self::API.'/checks', ['ledger_account_id' => $bank, 'check_number' => $number, 'check_date' => '2026-10-01', 'payee' => 'Landlord', 'lines' => [['account_id' => $rent, 'amount_cents' => 25000]]])->assertCreated();
        }
        $feed = $this->upload($bank, "Date,Description,Amount,Check Number\n12/01/2026,Check paid,-250.00,1002\n12/02/2026,Card,-250.00,\n")->json('data.feed_id');
        $rows = collect($this->getJson(self::API."/bank/transactions?feed={$feed}")->assertOk()->json('data'))->keyBy('description');
        $match = $rows['Check paid']['match'];
        $this->assertSame('Check 1002', $match['number']);
        // Two months old and no number: not offered as sure.
        $this->assertNull($rows['Card']['match']);

        $before = LedgerEntry::query()->count();
        $this->postJson(self::API.'/bank/transactions/confirm', ['items' => [
            ['id' => $rows['Check paid']['id'], 'entry_id' => $match['entry_id'], 'account_id' => $bank],
            // The same check can't be matched twice.
            ['id' => $rows['Card']['id'], 'entry_id' => $match['entry_id'], 'account_id' => $bank],
        ]])->assertOk()->assertJsonPath('data', ['confirmed' => 1, 'skipped' => 1]);
        $this->assertSame($before, LedgerEntry::query()->count());
        $this->getJson(self::API."/bank/transactions?feed={$feed}&view=sorted")->assertOk()->assertJsonPath('data.0.matched.0.number', 'Check 1002')->assertJsonPath('data.0.entry_id', null);

        // Voiding the check frees the transaction again.
        $check = LedgerEntry::query()->findOrFail($match['entry_id'])->source_id;
        $this->postJson(self::API."/checks/{$check}/void")->assertOk();
        $row = BankTransaction::query()->findOrFail($rows['Check paid']['id']);
        $this->assertSame('review', $row->status);
        $this->assertStringContainsString('has changed or is gone', $row->note);
        $this->assertDatabaseCount('bank_matches', 0);
    }

    public function test_matching_a_payment_on_a_stand_in_account_moves_the_money_to_the_bank_account(): void
    {
        $bank = $this->account('Checking', 'bank');
        $fees = $this->account('Bank fees', 'expenses');
        $income = $this->account('Work', 'income');
        $zelle = $this->account('Zelle', 'bank');
        $one = $this->journal($zelle, $income, 100000, '2026-12-01', 'Payment for invoice INV-1');
        $two = $this->journal($zelle, $income, 50000, '2026-12-02', 'Payment for invoice INV-2');
        $feed = $this->upload($bank, "Date,Description,Amount\n12/03/2026,Deposit,\"1,470.00\"\n12/03/2026,Zelle,500.00\n")->json('data.feed_id');
        $rows = collect($this->getJson(self::API."/bank/transactions?feed={$feed}")->json('data'))->keyBy('description');
        $this->assertSame($two, $rows['Zelle']['match']['entry_id']);
        $this->getJson(self::API."/bank/transactions/{$rows['Deposit']['id']}")->assertOk()->assertJsonCount(2, 'data.candidates');
        $this->getJson(self::API."/bank/transactions/{$rows['Deposit']['id']}?q=INV-1")->assertOk()->assertJsonCount(1, 'data.candidates');

        // One deposit for two payments, less a fee.
        $entry = $this->postJson(self::API."/bank/transactions/{$rows['Deposit']['id']}/sort", [
            'matches' => [['entry_id' => $one, 'account_id' => $zelle], ['entry_id' => $two, 'account_id' => $zelle]],
            'splits' => [['account_id' => $fees, 'amount_cents' => -3000]],
        ])->assertOk()->assertJsonPath('data.status', 'matched')->json('data.entry_id');
        $this->assertSame([[$bank, 147000, 0], [$zelle, 0, 100000], [$zelle, 0, 50000], [$fees, 3000, 0]], $this->lines($entry));
        $net = LedgerReports::netByAccount(null, '2026-12-20');
        $this->assertSame([147000, 0, 3000, -150000], [$net[$bank], $net[$zelle] ?? 0, $net[$fees], $net[$income]]);
        $this->assertNull($this->getJson(self::API."/bank/transactions?feed={$feed}")->json('data.0.match'));

        // Changing one of the payments undoes the whole match, so the bank account is never wrong in silence.
        $this->putJson(self::API."/entries/{$two}", ['entry_date' => '2026-12-02', 'lines' => [['account_id' => $zelle, 'debit_cents' => 40000, 'credit_cents' => 0], ['account_id' => $income, 'debit_cents' => 0, 'credit_cents' => 40000]]])->assertOk();
        $this->assertSame('review', BankTransaction::query()->findOrFail($rows['Deposit']['id'])->status);
        $this->assertNull(LedgerEntry::query()->find($entry));
        $this->assertDatabaseCount('bank_matches', 0);
        $this->deleteJson(self::API."/entries/{$one}")->assertNoContent();
    }

    public function test_an_expense_keeps_its_match_through_a_rebuild_and_loses_it_in_trash(): void
    {
        $bank = $this->account('Checking', 'bank');
        $expense = $this->postJson('/api/v1/expenses', ['title' => 'Lumber', 'category' => 'materials', 'amount_cents' => 12055, 'spent_on' => '2026-12-01'])->assertCreated()->json('data.id');
        $feed = $this->upload($bank, "Date,Description,Amount\n12/03/2026,Home Depot,-120.55\n")->json('data.feed_id');
        $row = $this->getJson(self::API."/bank/transactions?feed={$feed}")->json('data.0');
        $this->assertSame('expense', $row['match']['source_type']);
        $this->postJson(self::API."/bank/transactions/{$row['id']}/sort", ['matches' => [['entry_id' => $row['match']['entry_id'], 'account_id' => $row['match']['account_id']]]])->assertOk();
        LedgerPosting::rebuild();
        $this->assertSame('matched', BankTransaction::query()->findOrFail($row['id'])->status);
        $net = LedgerReports::netByAccount(null, '2026-12-20');
        $this->assertSame([-12055, 0], [$net[$bank], $net[$row['match']['account_id']] ?? 0]);
        $this->deleteJson("/api/v1/expenses/{$expense}")->assertNoContent();
        $this->assertSame('review', BankTransaction::query()->findOrFail($row['id'])->status);
        $this->assertSame(0, LedgerEntry::query()->where('source_type', 'bank')->count());
    }

    public function test_a_card_payment_between_two_fed_accounts_is_one_entry_and_reconciling_knows_what_the_bank_showed(): void
    {
        $bank = $this->account('Checking', 'bank');
        $card = $this->account('Visa', 'credit_card');
        $tools = $this->account('Tools', 'expenses');
        $checking = $this->upload($bank, "Date,Description,Amount\n12/05/2026,Visa payment,-45.00\n")->json('data.feed_id');
        $visa = $this->upload($card, "Date,Description,Amount\n12/01/2026,Saw blades,45.00\n12/06/2026,Payment received,-45.00\n", 'plus')->json('data.feed_id');
        $paid = $this->getJson(self::API."/bank/transactions?feed={$checking}")->json('data.0.id');
        $entry = $this->postJson(self::API."/bank/transactions/{$paid}/sort", ['splits' => [['account_id' => $card, 'amount_cents' => -4500]]])->assertOk()->json('data.entry_id');
        $rows = collect($this->getJson(self::API."/bank/transactions?feed={$visa}")->json('data'))->keyBy('description');
        $this->assertSame([4500, $entry], [$rows['Payment received']['amount_cents'], $rows['Payment received']['match']['entry_id']]);
        $this->postJson(self::API."/bank/transactions/{$rows['Payment received']['id']}/sort", ['matches' => [['entry_id' => $entry, 'account_id' => $card]]])->assertOk()->assertJsonPath('data.entry_id', null);
        $this->postJson(self::API."/bank/transactions/{$rows['Saw blades']['id']}/sort", ['splits' => [['account_id' => $tools, 'amount_cents' => -4500]]])->assertOk();
        $this->assertSame([[$card, 0, 4500], [$tools, 4500, 0]], $this->lines(LedgerEntry::query()->where('source_id', $rows['Saw blades']['id'])->value('id')));

        $extra = $this->journal($bank, $tools, 100, '2026-12-05', 'Not at the bank');
        $record = $this->postJson(self::API.'/reconciliations', ['account_id' => $bank, 'statement_date' => '2026-12-31', 'statement_balance_cents' => -4500])->assertCreated()->json('data');
        $lines = collect($record['lines'])->keyBy('entry_id');
        $this->assertSame([true, false], [$lines[$entry]['on_feed'], $lines[$extra]['on_feed']]);
        $this->patchJson(self::API."/reconciliations/{$record['id']}", ['cleared' => [$lines[$entry]['id']]])->assertOk();
        $this->postJson(self::API."/reconciliations/{$record['id']}/finish")->assertOk();
        $this->postJson(self::API."/bank/transactions/{$paid}/undo")->assertConflict();
    }

    public function test_connecting_a_bank_through_plaid_brings_in_posted_transactions_only(): void
    {
        $this->plaidKeys();
        $bank = $this->account('Checking', 'bank');
        $this->fakePlaid([
            'link/token/create' => ['link_token' => 'link-1', 'hosted_link_url' => 'https://secure.plaid.com/hl/abc', 'expiration' => '2026-12-20T10:30:00Z'],
            'link/token/get' => ['link_sessions' => [['finished_at' => '2026-12-20T10:05:00Z', 'results' => ['item_add_results' => [['public_token' => 'public-1', 'institution' => ['name' => 'Chase'], 'accounts' => [
                ['id' => 'acc-1', 'name' => 'Business Checking', 'mask' => '4321', 'type' => 'depository'], ['id' => 'acc-2', 'name' => 'Personal', 'mask' => '9', 'type' => 'depository'], ['id' => 'acc-3', 'name' => 'IRA', 'type' => 'investment']]]]]]]],
            'item/public_token/exchange' => ['access_token' => 'access-secret-2', 'item_id' => 'item-1'],
            'transactions/sync' => fn (Outgoing $request): array => ($request['cursor'] ?? '') === ''
                ? ['added' => [$this->plaidRow('t1', 40.1), $this->plaidRow('t2', 12, ['pending' => true]), $this->plaidRow('t3', 9, ['account_id' => 'acc-2']), $this->plaidRow('t4', 9, ['date' => '2026-11-30'])],
                    'modified' => [], 'removed' => [], 'next_cursor' => 'c1', 'has_more' => true, 'accounts' => [['account_id' => 'acc-1', 'name' => 'Business Checking', 'mask' => '4321', 'type' => 'depository', 'balances' => ['current' => 1234.56]]]]
                : ['added' => [$this->plaidRow('t5', -500, ['merchant_name' => null, 'name' => 'ZELLE FROM RIVERA'])], 'modified' => [], 'removed' => [], 'next_cursor' => 'c2', 'has_more' => false],
        ]);

        $this->postJson(self::API.'/bank/link')->assertCreated()->assertJsonPath('data.url', 'https://secure.plaid.com/hl/abc');
        $this->postJson(self::API.'/bank/link/finish')->assertOk()->assertJsonPath('data.connected', 1);
        $this->postJson(self::API.'/bank/link/finish')->assertOk()->assertJsonPath('data.connected', 0);
        $this->assertDatabaseCount('bank_link_sessions', 0);
        $this->assertSame(['Business Checking', 'Personal'], BankFeed::query()->orderBy('id')->pluck('name')->all());
        Http::assertSent(fn (Outgoing $request): bool => str_ends_with($request->url(), 'link/token/create') && $request['user'] === ['client_user_id' => 'staff-'.$this->admin->id]
            && ! str_contains($request->body(), $this->admin->email) && $request->hasHeader('PLAID-SECRET'));

        // Nothing comes in until someone says where it goes in the books.
        $connection = BankConnection::query()->firstOrFail();
        $this->postJson(self::API."/bank/connections/{$connection->id}/sync")->assertOk()->assertJsonPath('data.added', 0);
        $feed = BankFeed::query()->where('external_id', 'acc-1')->value('id');
        $this->patchJson(self::API."/bank/feeds/{$feed}", ['ledger_account_id' => $this->account('Visa', 'credit_card'), 'start_date' => '2026-12-01'])->assertUnprocessable();
        $this->patchJson(self::API."/bank/feeds/{$feed}", ['ledger_account_id' => $bank])->assertUnprocessable()->assertJsonValidationErrors('start_date');
        $this->patchJson(self::API."/bank/feeds/{$feed}", ['ledger_account_id' => $bank, 'start_date' => '2026-12-01'])->assertOk();
        $this->postJson(self::API."/bank/connections/{$connection->id}/sync")->assertOk()->assertJsonPath('data.added', 2)->assertJsonPath('data.more', false);
        $this->assertSame([['t1', -4010, 'Shell'], ['t5', 50000, 'ZELLE FROM RIVERA']], BankTransaction::query()->orderBy('id')->get()->map(fn ($row): array => [$row->external_id, $row->amount_cents, $row->description])->all());
        $this->getJson(self::API.'/bank')->assertJsonPath('data.0.bank_balance_cents', 123456)->assertJsonPath('meta.connections.0.name', 'Chase');
        $this->upload($bank, "Date,Description,Amount\n12/01/2026,X,1.00\n")->assertConflict();
    }

    public function test_bank_corrections_reach_sorted_transactions_without_changing_the_books_silently(): void
    {
        $this->plaidKeys();
        $bank = $this->account('Checking', 'bank');
        $fuel = $this->account('Fuel', 'expenses');
        $connection = $this->connection($bank);
        $page = ['added' => [$this->plaidRow('t1', 40), $this->plaidRow('t2', 30), $this->plaidRow('t3', 20)], 'modified' => [], 'removed' => [], 'next_cursor' => 'c1', 'has_more' => false];
        $this->fakePlaid(['transactions/sync' => function () use (&$page): array {
            return $page;
        }]);
        BankSync::sync($connection);
        $ids = BankTransaction::query()->pluck('id', 'external_id');
        foreach (['t1' => -4000, 't2' => -3000] as $key => $cents) {
            $this->postJson(self::API."/bank/transactions/{$ids[$key]}/sort", ['splits' => [['account_id' => $fuel, 'amount_cents' => $cents]]])->assertOk();
        }
        $page = ['added' => [], 'modified' => [$this->plaidRow('t1', 45)], 'removed' => [['transaction_id' => 't2'], ['transaction_id' => 't3']], 'next_cursor' => 'c2', 'has_more' => false];
        BankSync::sync($connection);
        $this->assertNull(BankTransaction::query()->find($ids['t3']));
        $this->getJson(self::API."/bank/transactions/{$ids['t1']}")->assertJsonPath('data.amount_cents', -4000)->assertJsonPath('data.bank_change.amount_cents', -4500);
        $this->getJson(self::API."/bank/transactions/{$ids['t2']}")->assertJsonPath('data.bank_change.removed', true);
        $this->assertSame(-7000, LedgerReports::netByAccount(null, '2026-12-20')[$bank]);
        $this->postJson(self::API."/bank/transactions/{$ids['t1']}/undo")->assertOk();
        $this->postJson(self::API."/bank/transactions/{$ids['t2']}/undo")->assertOk();
        $this->assertSame([[$ids['t1'], -4500, 'review']], BankTransaction::query()->get()->map(fn ($row): array => [$row->id, $row->amount_cents, $row->status])->all());
    }

    public function test_a_page_run_the_bank_interrupts_starts_again_without_doubling(): void
    {
        $this->plaidKeys();
        $connection = $this->connection($this->account('Checking', 'bank'));
        $calls = [];
        $this->fakePlaid(['transactions/sync' => function (Outgoing $request) use (&$calls) {
            $calls[] = $request['cursor'] ?? null;

            return match (count($calls)) {
                1, 3 => ['added' => [$this->plaidRow('t1', 40)], 'modified' => [], 'removed' => [], 'next_cursor' => 'c1', 'has_more' => true],
                2 => Http::response(['error_code' => 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'], 400),
                default => ['added' => [], 'modified' => [], 'removed' => [], 'next_cursor' => 'c2', 'has_more' => false],
            };
        }]);
        $this->assertSame(['added' => 1, 'more' => false, 'ready' => true], BankSync::sync($connection));
        $this->assertSame([null, 'c1', null, 'c1'], $calls);
        $this->assertSame(1, BankTransaction::query()->count());
        $this->assertSame(['c2', 'c2'], [$connection->fresh()->cursor, $connection->fresh()->loop_cursor]);
    }

    public function test_a_bank_that_wants_a_new_sign_in_tells_admins_once_and_can_be_repaired(): void
    {
        $this->plaidKeys();
        $connection = $this->connection($this->account('Checking', 'bank'));
        $this->fakePlaid([
            'transactions/sync' => fn () => Http::response(['error_code' => 'ITEM_LOGIN_REQUIRED'], 400),
            'link/token/create' => ['link_token' => 'link-2', 'hosted_link_url' => 'https://secure.plaid.com/hl/fix', 'expiration' => null],
            'link/token/get' => ['link_sessions' => [['finished_at' => '2026-12-20T10:05:00Z', 'results' => null]]],
            'accounts/get' => ['accounts' => []],
        ]);
        $this->postJson(self::API."/bank/connections/{$connection->id}/sync")->assertUnprocessable()->assertJsonValidationErrors(['plaid' => 'sign in again']);
        $this->postJson(self::API."/bank/connections/{$connection->id}/sync")->assertUnprocessable();
        $this->artisan('crm:sync-bank-feeds')->assertSuccessful();
        $this->assertSame([$this->admin->id], CrmNotification::query()->where('kind', 'integration')->pluck('user_id')->all());
        $this->getJson(self::API.'/bank')->assertJsonPath('meta.connections.0.status', 'needs_login');
        $this->postJson(self::API.'/bank/link', ['connection_id' => $connection->id])->assertCreated();
        Http::assertSent(fn (Outgoing $request): bool => str_ends_with($request->url(), 'link/token/create') && $request['access_token'] === 'access-secret' && ! isset($request['products']));
        $this->postJson(self::API.'/bank/link/finish')->assertOk()->assertJsonPath('data.repaired', 1);
        $this->assertSame('active', $connection->fresh()->status);
    }

    public function test_disconnecting_ends_it_at_plaid_first_and_a_new_connection_carries_on(): void
    {
        $this->plaidKeys();
        $bank = $this->account('Checking', 'bank');
        $fuel = $this->account('Fuel', 'expenses');
        $connection = $this->connection($bank);
        $answer = Http::response(['error_code' => 'INTERNAL_SERVER_ERROR'], 500);
        $rows = [$this->plaidRow('t1', 40), $this->plaidRow('t2', 30)];
        $this->fakePlaid(['item/remove' => function () use (&$answer) {
            return $answer;
        }, 'transactions/sync' => function () use (&$rows): array {
            return ['added' => $rows, 'modified' => [], 'removed' => [], 'next_cursor' => 'c', 'has_more' => false];
        }]);
        BankSync::sync($connection);
        $sorted = BankTransaction::query()->where('external_id', 't1')->value('id');
        $this->postJson(self::API."/bank/transactions/{$sorted}/sort", ['splits' => [['account_id' => $fuel, 'amount_cents' => -4000]]])->assertOk();

        // The keys stay while a bank is connected: without them Plaid couldn't be told to stop.
        $this->deleteJson('/api/v1/integrations/plaid', ['confirmation' => 'DELETE', 'current_password' => 'password'])->assertUnprocessable();
        $this->deleteJson(self::API."/bank/connections/{$connection->id}")->assertUnprocessable();
        $this->deleteJson(self::API."/bank/connections/{$connection->id}", ['confirmation' => 'DELETE'])->assertUnprocessable()->assertJsonValidationErrors('connection');
        $this->assertDatabaseCount('bank_connections', 1);
        $answer = ['request_id' => 'x'];
        $this->deleteJson(self::API."/bank/connections/{$connection->id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseCount('bank_connections', 0);
        $this->assertSame(2, BankTransaction::query()->count());

        // Connected again: Plaid gives every transaction a new id, but they are recognised.
        $again = $this->connection(null, 'item-9');
        $feed = $again->feeds()->value('id');
        $this->patchJson(self::API."/bank/feeds/{$feed}", ['ledger_account_id' => $bank, 'start_date' => '2026-12-01'])->assertOk();
        $rows = [$this->plaidRow('n1', 40), $this->plaidRow('n2', 30), $this->plaidRow('n3', 30)];
        $this->assertSame(1, BankSync::sync($again->fresh())['added']);
        $this->assertSame([1, 3], [BankFeed::query()->count(), BankTransaction::query()->count()]);
        $this->assertSame(['n1', 'added'], [BankTransaction::query()->findOrFail($sorted)->external_id, BankTransaction::query()->findOrFail($sorted)->status]);
    }

    public function test_plaid_keys_are_checked_before_they_are_saved(): void
    {
        $code = 'INVALID_API_KEYS';
        $this->fakePlaid(['institutions/get' => function () use (&$code) {
            return $code === null ? ['institutions' => []] : Http::response(['error_code' => $code], 400);
        }]);
        $keys = ['current_password' => 'password', 'environment' => 'production', 'client_id' => str_repeat('a1', 12), 'secret' => str_repeat('b2', 15)];
        $this->putJson('/api/v1/integrations/plaid', ['secret' => 'short'] + $keys)->assertUnprocessable()->assertJsonValidationErrors('secret');
        $this->putJson('/api/v1/integrations/plaid', $keys)->assertUnprocessable()->assertJsonValidationErrors('keys');
        $this->postJson(self::API.'/bank/link')->assertConflict();
        $code = null;
        $this->putJson('/api/v1/integrations/plaid', $keys)->assertOk()->assertJsonPath('check.ok', true);
        $this->assertTrue(Plaid::enabled());
        $this->getJson(self::API.'/bank')->assertJsonPath('meta.plaid_ready', true)->assertJsonPath('meta.plaid_test_mode', false);
        $this->connection();
        $this->putJson('/api/v1/integrations/plaid', ['environment' => 'sandbox'] + $keys)->assertUnprocessable()->assertJsonValidationErrors('client_id');
        $this->putJson('/api/v1/integrations/plaid', ['secret' => str_repeat('c3', 15)] + $keys)->assertOk();
    }

    // ----- Helpers ------------------------------------------------------------------------

    private function account(string $name, string $type): int
    {
        return $this->postJson(self::API.'/accounts', ['name' => $name, 'type' => $type])->assertCreated()->json('data.id');
    }

    private function journal(int $debit, int $credit, int $cents, string $date, string $memo): int
    {
        return $this->postJson(self::API.'/entries', ['entry_date' => $date, 'memo' => $memo, 'lines' => [
            ['account_id' => $debit, 'debit_cents' => $cents, 'credit_cents' => 0], ['account_id' => $credit, 'debit_cents' => 0, 'credit_cents' => $cents],
        ]])->assertCreated()->json('data.id');
    }

    private function upload(int $account, string $csv, string $moneyOut = 'minus'): TestResponse
    {
        return $this->post(self::API.'/bank/import', ['ledger_account_id' => $account, 'money_out' => $moneyOut, 'file' => UploadedFile::fake()->createWithContent('statement.csv', $csv)], ['Accept' => 'application/json']);
    }

    /** @return array{rows: list<array<string, mixed>>, skipped: list<array<string, mixed>>} */
    private function csv(string $text, bool $flip): array
    {
        $path = tempnam(sys_get_temp_dir(), 'csv');
        file_put_contents($path, $text);
        try {
            return BankCsv::read($path, $flip);
        } catch (ValidationException $error) {
            $this->fail($error->getMessage());
        } finally {
            unlink($path);
        }
    }

    /** @return list<array{int, int, int}> account, debit, credit */
    private function lines(int $entry): array
    {
        return LedgerEntry::query()->findOrFail($entry)->lines()->get()->map(fn ($line): array => [$line->ledger_account_id, $line->debit_cents, $line->credit_cents])->all();
    }

    private function plaidKeys(): void
    {
        config(['services.plaid.client_id' => str_repeat('a1', 12), 'services.plaid.secret' => str_repeat('b2', 15)]);
    }

    private function connection(?int $account = null, string $item = 'item-1'): BankConnection
    {
        $connection = BankConnection::query()->create(['item_id' => $item, 'access_token' => 'access-secret', 'institution_name' => 'Chase', 'status' => 'active']);
        BankFeed::query()->create(['bank_connection_id' => $connection->id, 'external_id' => 'acc-1', 'name' => 'Business Checking', 'kind' => 'bank', 'ledger_account_id' => $account, 'start_date' => $account ? '2026-12-01' : null]);

        return $connection;
    }

    /**
     * @param  array<string, mixed>  $extra
     * @return array<string, mixed>
     */
    private function plaidRow(string $id, float $amount, array $extra = []): array
    {
        return $extra + ['transaction_id' => $id, 'account_id' => 'acc-1', 'amount' => $amount, 'date' => '2026-12-10', 'name' => 'SHELL OIL 123', 'merchant_name' => 'Shell',
            'pending' => false, 'iso_currency_code' => 'USD', 'check_number' => null, 'personal_finance_category' => ['primary' => 'TRANSPORTATION']];
    }

    /** @param array<string, mixed> $answers by path: an answer, or a function that gives one */
    private function fakePlaid(array $answers): void
    {
        Http::fake(function (Outgoing $request) use ($answers) {
            $path = ltrim((string) parse_url($request->url(), PHP_URL_PATH), '/');
            $this->assertStringStartsWith('https://production.plaid.com/', $request->url());
            $this->assertArrayHasKey($path, $answers, "Unexpected Plaid request {$path}");
            $answer = is_callable($answers[$path]) ? $answers[$path]($request) : $answers[$path];

            return is_array($answer) ? Http::response($answer) : $answer;
        });
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
