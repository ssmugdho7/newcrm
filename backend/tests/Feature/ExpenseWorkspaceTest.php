<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\LedgerAccount;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

/** Expenses as in the legacy CRM: totals, filters, own categories, taxes, repeating, import and charging one to the customer. */
class ExpenseWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private const ROOT = '/api/v1/expenses';

    private User $admin;

    private User $viewer;

    private CustomerAccount $customer;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-15 15:00:00');
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $this->customer = CustomerAccount::factory()->create(['name' => 'Rivera Family']);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function expense(string $title, array $values = []): Expense
    {
        return tap((new Expense)->forceFill($values + ['title' => $title, 'category' => 'materials', 'amount_cents' => 10_000, 'spent_on' => '2026-12-01', 'billable' => false, 'recorded_by' => $this->admin->id]))->save();
    }

    private function invoice(): SalesDocument
    {
        return tap((new SalesDocument)->forceFill(['kind' => 'invoice', 'status' => 'published', 'title' => 'Work', 'items' => [], 'total_cents' => 0, 'customer_account_id' => $this->customer->id, 'created_by' => $this->admin->id]))->save();
    }

    /** @return list<string> */
    private function titles(string $query): array
    {
        return $this->getJson(self::ROOT.'?'.$query)->assertOk()->json('data.*.title');
    }

    public function test_the_totals_filters_sorting_and_file_agree(): void
    {
        $invoice = $this->invoice();
        $this->expense('Lumber', ['amount_cents' => 50_000, 'billable' => true, 'customer_account_id' => $this->customer->id, 'reference' => 'PO-7', 'payment_method' => 'card']);
        $this->expense('Permit fee', ['amount_cents' => 20_000, 'billable' => true, 'customer_account_id' => $this->customer->id, 'billed_document_id' => $invoice->id, 'category' => 'permits']);
        $this->expense('Diesel', ['amount_cents' => 5_000, 'category' => 'vehicle', 'repeat_every' => 1, 'repeat_unit' => 'month', 'next_repeat_on' => '2027-01-01']);
        $this->expense('Old saw', ['amount_cents' => 90_000, 'spent_on' => '2025-06-01']);

        $this->as($this->viewer)->getJson(self::ROOT.'/summary?year=2026')->assertOk()
            ->assertJsonPath('data.total', ['count' => 3, 'cents' => 75_000])
            ->assertJsonPath('data.states.billable', ['count' => 2, 'cents' => 70_000])
            ->assertJsonPath('data.states.non_billable', ['count' => 1, 'cents' => 5_000])
            ->assertJsonPath('data.states.unbilled', ['count' => 1, 'cents' => 50_000])
            ->assertJsonPath('data.states.billed', ['count' => 1, 'cents' => 20_000])
            ->assertJsonPath('data.years', [2026, 2025]);
        $this->getJson(self::ROOT.'/summary')->assertJsonPath('data.total.count', 4);
        $this->assertSame(['Lumber'], $this->titles('state=unbilled'));
        $this->assertSame(['Diesel'], $this->titles('state=repeating'));
        $this->assertSame(['Lumber'], $this->titles('q=PO-7'));
        $this->assertSame(['Lumber'], $this->titles('method=card'));
        $this->assertSame(['Old saw', 'Lumber'], $this->titles('amount_from=50000&sort=amount'));
        $this->assertSame(['Diesel', 'Permit fee', 'Lumber'], $this->titles('year=2026&sort=amount&direction=asc'));
        $this->assertCount(4, $this->titles('sort=category'));
        $this->assertCount(4, $this->titles('sort=customer'));
        $this->assertCount(4, $this->titles('state=no_receipt'));
        $this->getJson(self::ROOT.'?state=billed')->assertJsonPath('data.0.invoice.id', $invoice->id)->assertJsonPath('data.0.category_name', 'Permits and fees');

        $file = $this->get(self::ROOT.'/export?year=2026&sort=name&direction=asc')->assertOk()->getContent();
        $this->assertStringContainsString('Lumber', $file);
        $this->assertStringContainsString('PO-7', $file);
        $this->assertStringNotContainsString('Old saw', $file);
        $this->as(User::factory()->create(['role' => UserRole::Staff]))->getJson(self::ROOT.'/summary')->assertForbidden();
    }

    public function test_taxes_are_part_of_the_amount_or_added_to_it(): void
    {
        $input = ['title' => 'Tiles', 'category' => 'materials', 'spent_on' => '2026-12-10', 'amount_cents' => 10_000, 'reference' => 'R-1', 'payment_method' => 'check',
            'taxes' => [['name' => 'NJ sales tax', 'rate_milli' => 6625], ['name' => 'City', 'rate_milli' => 1000]]];
        $id = $this->as($this->admin)->postJson(self::ROOT, $input + ['tax_included' => false])->assertCreated()
            ->assertJsonPath('data.amount_cents', 10_763)->assertJsonPath('data.tax_cents', 763)->assertJsonPath('data.taxes.1.name', 'City')->json('data.id');
        $this->patchJson(self::ROOT."/{$id}", ['amount_cents' => 10_763] + $input)->assertOk()->assertJsonPath('data.amount_cents', 10_763)->assertJsonPath('data.tax_cents', 763);
        $this->patchJson(self::ROOT."/{$id}", ['taxes' => []] + $input)->assertOk()->assertJsonPath('data.tax_cents', 0);
        $this->patchJson(self::ROOT."/{$id}", ['payment_method' => 'gold'] + $input)->assertJsonValidationErrors('payment_method');
    }

    public function test_an_expense_repeats_by_itself_and_can_invoice_the_customer_each_time(): void
    {
        $input = ['title' => 'Dumpster', 'category' => 'equipment', 'spent_on' => '2026-12-15', 'amount_cents' => 30_000, 'repeat_every' => 1, 'repeat_unit' => 'month', 'repeat_cycles' => 2, 'repeat_invoice' => true];
        $this->as($this->admin)->postJson(self::ROOT, $input)->assertJsonValidationErrors('repeat_invoice');
        $id = $this->postJson(self::ROOT, $input + ['billable' => true, 'customer_account_id' => $this->customer->id])->assertCreated()
            ->assertJsonPath('data.repeat.next_on', '2027-01-15')->assertJsonPath('data.repeat.invoice', true)->json('data.id');

        $this->artisan('crm:recurring-expenses')->assertSuccessful();
        $this->assertSame(1, Expense::count());
        $this->travelTo('2027-01-15 15:00:00');
        $this->artisan('crm:recurring-expenses')->assertSuccessful();
        $this->artisan('crm:recurring-expenses')->assertSuccessful();
        $copy = Expense::query()->where('recurring_parent_id', $id)->sole();
        $this->assertSame(['2027-01-15', 30_000, null], [$copy->spent_on->toDateString(), $copy->amount_cents, $copy->repeat_every]);
        $this->assertSame(['invoice', 'draft', 30_000], [$copy->billedDocument->kind, $copy->billedDocument->status, $copy->billedDocument->total_cents]);

        $this->travelTo('2027-05-20 15:00:00');
        $this->artisan('crm:recurring-expenses')->assertSuccessful();
        $this->artisan('crm:recurring-expenses')->assertSuccessful();
        $this->assertSame(2, Expense::query()->where('recurring_parent_id', $id)->count());
        $this->as($this->viewer)->getJson(self::ROOT."/{$id}")->assertJsonPath('data.repeats_made', 2)->assertJsonPath('data.repeat.next_on', null);
        $this->assertCount(2, $this->titles("parent={$id}"));
    }

    public function test_a_billable_expense_becomes_an_invoice_once(): void
    {
        $expense = $this->expense('Crane day', ['billable' => true]);
        $this->as($this->viewer)->postJson(self::ROOT."/{$expense->id}/invoice")->assertForbidden();
        $this->as($this->admin)->postJson(self::ROOT."/{$expense->id}/invoice")->assertStatus(409);
        $expense->forceFill(['customer_account_id' => $this->customer->id])->save();
        $invoice = $this->postJson(self::ROOT."/{$expense->id}/invoice")->assertCreated()->json('data.id');
        $this->assertDatabaseHas('sales_documents', ['id' => $invoice, 'kind' => 'invoice', 'status' => 'draft', 'total_cents' => 10_000, 'customer_account_id' => $this->customer->id]);
        $this->postJson(self::ROOT."/{$expense->id}/invoice")->assertStatus(409);
        $input = ['title' => 'Crane day', 'category' => 'materials', 'spent_on' => '2026-12-01', 'amount_cents' => 12_000];
        $this->patchJson(self::ROOT."/{$expense->id}", $input)->assertJsonValidationErrors('billable');
        $this->patchJson(self::ROOT."/{$expense->id}", $input + ['billable' => true, 'customer_account_id' => $this->customer->id])->assertOk();
    }

    public function test_many_expenses_change_at_once(): void
    {
        $invoice = $this->invoice();
        [$first, $billed] = [$this->expense('A', ['billable' => true]), $this->expense('B', ['billable' => true, 'customer_account_id' => $this->customer->id, 'billed_document_id' => $invoice->id])];
        $card = LedgerAccount::query()->whereIn('type', Expense::PAID_WITH)->where('active', true)->firstOrFail();
        $ids = [$first->id, $billed->id];
        $this->as($this->viewer)->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'category' => 'office'])->assertForbidden();
        $this->as($this->admin)->postJson(self::ROOT.'/bulk', ['ids' => $ids])->assertJsonValidationErrors('ids');
        $this->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'category' => 'office', 'payment_method' => 'cash', 'paid_from_account_id' => $card->id])->assertJsonPath('data', ['changed' => 2, 'kept' => 0]);
        $this->assertSame(['office', 'cash', $card->id], array_values($first->fresh()->only(['category', 'payment_method', 'paid_from_account_id'])));
        $this->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'billable' => false])->assertJsonPath('data', ['changed' => 1, 'kept' => 1]);
        $this->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'delete' => true])->assertJsonValidationErrors('confirmation');
        $this->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'delete' => true, 'confirmation' => 'DELETE'])->assertJsonPath('data.changed', 2);
        $this->assertSame(0, Expense::count());
        $this->assertSame(2, Expense::onlyTrashed()->count());
    }

    public function test_a_spreadsheet_is_checked_and_then_added(): void
    {
        $project = Project::factory()->create(['name' => 'Rivera roof', 'customer_account_id' => $this->customer->id]);
        $csv = "Date,Amount,Expense name,Category,Customer,Project,Payment mode,Billable,Reference #\n"
            ."3/14/2026,\"1,249.90\",Shingles,materials,,Rivera Roof,Credit Card,yes,INV-9\n"
            ."2026-04-02,80,Lunch,Meals,,,Cash,no,\n"
            ."someday,80,Paint,,,,,,\n"
            ."2026-04-02,80,Nails,,Nobody Known,,,,\n";
        $send = fn (array $extra = []) => $this->post(self::ROOT.'/import', ['file' => UploadedFile::fake()->createWithContent('expenses.csv', $csv), 'category' => 'other'] + $extra, ['Accept' => 'application/json']);
        $this->as($this->viewer);
        $send()->assertForbidden();
        $this->as($this->admin);
        $send(['dry_run' => '1'])->assertOk()->assertJsonPath('data.ready', 2)->assertJsonPath('data.skipped_count', 2)->assertJsonPath('data.total_cents', 132_990)->assertJsonPath('data.created', 0);
        $this->assertSame(0, Expense::count());
        $send()->assertOk()->assertJsonPath('data.created', 2)->assertJsonPath('data.skipped.0.row', 4);
        $shingles = Expense::query()->where('title', 'Shingles')->sole();
        $this->assertSame(['materials', 124_990, '2026-03-14', true, 'card', 'INV-9', $project->id, $this->customer->id],
            [$shingles->category, $shingles->amount_cents, $shingles->spent_on->toDateString(), $shingles->billable, $shingles->payment_method, $shingles->reference, $shingles->project_id, $shingles->customer_account_id]);
        $this->assertSame('other', Expense::query()->where('title', 'Lunch')->value('category'));
    }

    public function test_administrators_keep_their_own_categories(): void
    {
        $this->as($this->viewer)->getJson('/api/v1/expense-categories')->assertOk()->assertJsonPath('data.0.key', 'materials');
        $this->postJson('/api/v1/expense-categories', ['name' => 'Meals'])->assertForbidden();
        $id = $this->as($this->admin)->postJson('/api/v1/expense-categories', ['name' => 'Meals & drinks'])->assertCreated()->assertJsonPath('data.key', 'meals_drinks')->json('data.id');
        $this->postJson('/api/v1/expense-categories', ['name' => 'Meals & drinks'])->assertJsonValidationErrors('name');
        $expense = $this->expense('Lunch', ['category' => 'meals_drinks']);
        $this->patchJson("/api/v1/expense-categories/{$id}", ['name' => 'Food'])->assertOk();
        $this->getJson(self::ROOT."/{$expense->id}")->assertJsonPath('data.category_name', 'Food');
        $this->deleteJson("/api/v1/expense-categories/{$id}")->assertStatus(409);
        $materials = ExpenseCategory::query()->where('key', 'materials')->value('id');
        $this->deleteJson("/api/v1/expense-categories/{$materials}")->assertStatus(409);
        $expense->forceDelete();
        $order = ExpenseCategory::query()->orderByDesc('id')->pluck('id')->all();
        $this->putJson('/api/v1/expense-categories/order', ['ids' => $order])->assertOk()->assertJsonPath('data.0.name', 'Food');
        $this->deleteJson("/api/v1/expense-categories/{$id}")->assertNoContent();
    }

    public function test_reminders_and_tasks_can_be_about_an_expense(): void
    {
        $expense = $this->expense('Generator');
        $this->as($this->admin)->postJson('/api/v1/reminders', ['subject_type' => 'expense', 'subject_id' => $expense->id, 'note' => 'Ask for the refund', 'remind_at' => now()->addDay()->toISOString()])->assertCreated();
        $this->getJson("/api/v1/reminders?subject_type=expense&subject_id={$expense->id}")->assertOk()->assertJsonPath('data.0.note', 'Ask for the refund');
        $this->postJson('/api/v1/tasks', ['name' => 'Return it', 'status' => 'not_started', 'priority' => 'medium', 'client_visible' => false, 'expense_id' => $expense->id])->assertCreated();
        $this->getJson("/api/v1/tasks?expense={$expense->id}")->assertJsonPath('data.0.name', 'Return it');
    }
}
