<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DashboardLayoutTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    public function test_each_person_orders_and_hides_their_own_widgets(): void
    {
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $books = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);

        // Without the sales grant there is no invoice widget, and it can't be saved either.
        $this->authenticate($crew);
        $default = $this->getJson('/api/v1/dashboard')->assertOk()->json('data.layout');
        $this->assertSame(['announcements', 'lead_totals', 'pipeline_mix', 'my_todos', 'my_tasks', 'coming_up', 'world_clocks', 'recent_leads'], $default['order']);
        $this->assertSame([], $default['hidden']);
        $this->assertSame('My to-dos', $default['labels']['my_todos']);
        $this->putJson('/api/v1/dashboard/layout', ['order' => ['unpaid_invoices'], 'hidden' => []])->assertUnprocessable()->assertJsonValidationErrors('order.0');
        $this->putJson('/api/v1/dashboard/layout', ['order' => ['my_todos', 'my_todos'], 'hidden' => []])->assertUnprocessable();
        $this->putJson('/api/v1/dashboard/layout', ['order' => ['bogus'], 'hidden' => []])->assertUnprocessable();

        $this->putJson('/api/v1/dashboard/layout', ['order' => ['my_tasks', 'my_todos', 'recent_leads'], 'hidden' => ['recent_leads', 'pipeline_mix']])->assertOk()
            // Widgets left out of the order keep their default place around the ones that were placed.
            ->assertJsonPath('data.order', ['announcements', 'lead_totals', 'pipeline_mix', 'my_tasks', 'my_todos', 'coming_up', 'world_clocks', 'recent_leads'])
            ->assertJsonPath('data.hidden', ['recent_leads', 'pipeline_mix']);
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.layout.hidden', ['recent_leads', 'pipeline_mix'])
            ->assertJsonPath('data.recent_leads', [])->assertJsonPath('data.my_todos.open', 0);

        // Someone else's layout is their own.
        $this->authenticate($books);
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.layout.hidden', [])->assertJsonPath('data.layout.order.6', 'unpaid_invoices');

        // An empty order and hidden list resets to the default.
        $this->authenticate($crew);
        $this->putJson('/api/v1/dashboard/layout', ['order' => [], 'hidden' => []])->assertOk()->assertJsonPath('data.order', $default['order']);
        $this->assertNull($crew->fresh()->dashboard_layout);

        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->putJson('/api/v1/dashboard/layout', ['order' => [], 'hidden' => []])->assertForbidden();
    }

    public function test_the_widgets_show_the_persons_own_work_and_money_owed(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $tomorrow = CarbonImmutable::now('America/New_York')->addDay()->setTime(10, 0)->utc();

        $this->authenticate($admin);
        $this->postJson('/api/v1/tasks', ['name' => 'Measure kitchen', 'status' => 'not_started', 'client_visible' => false, 'due_on' => CarbonImmutable::now('America/New_York')->subDays(2)->toDateString(), 'assignee_ids' => [$crew->id]])->assertCreated();
        $this->postJson('/api/v1/tasks', ['name' => 'Done already', 'status' => 'completed', 'client_visible' => false, 'assignee_ids' => [$crew->id]])->assertCreated();
        $this->postJson('/api/v1/tasks', ['name' => 'Not mine', 'status' => 'not_started', 'client_visible' => false, 'assignee_ids' => [$admin->id]])->assertCreated();
        $this->postJson('/api/v1/appointments', ['title' => 'Estimate visit', 'starts_at' => $tomorrow->toIso8601String(), 'ends_at' => $tomorrow->addHour()->toIso8601String(), 'attendee_ids' => [$crew->id]])->assertCreated();
        $this->postJson('/api/v1/calendar-events', ['title' => 'Office closed', 'starts_at' => $tomorrow->toIso8601String(), 'is_public' => true])->assertCreated();
        $this->postJson('/api/v1/calendar-events', ['title' => 'Admin dentist', 'starts_at' => $tomorrow->toIso8601String(), 'is_public' => false])->assertCreated();
        $account = CustomerAccount::factory()->create();
        foreach ([[50000, 0, '-40 days'], [20000, 5000, '+10 days'], [9000, 9000, '-40 days']] as [$total, $paid, $due]) {
            (new SalesDocument)->forceFill(['customer_account_id' => $account->id, 'created_by' => $admin->id, 'kind' => 'invoice', 'status' => 'published', 'title' => 'Invoice',
                'revision' => 1, 'issue_date' => date('Y-m-d', strtotime('-60 days')), 'due_date' => date('Y-m-d', strtotime($due)),
                'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => $total]], 'total_cents' => $total, 'subtotal_cents' => $total, 'paid_cents' => $paid])->save();
        }
        $this->getJson('/api/v1/dashboard')->assertOk()
            ->assertJsonPath('data.unpaid_invoices', ['count' => 2, 'balance_cents' => 65000, 'overdue_count' => 1, 'overdue_cents' => 50000]);

        $this->authenticate($crew);
        $this->postJson('/api/v1/todos', ['body' => 'Order tile'])->assertCreated();
        $this->postJson('/api/v1/todos', ['body' => 'Call back', 'status' => 'doing'])->assertCreated();
        $data = $this->getJson('/api/v1/dashboard')->assertOk()->json('data');
        $this->assertSame(2, $data['my_todos']['open']);
        $this->assertSame('Call back', $data['my_todos']['items'][0]['body'], 'items in progress come first');
        $this->assertSame([1, 1, 'Measure kitchen'], [$data['my_tasks']['open'], $data['my_tasks']['overdue'], $data['my_tasks']['items'][0]['name']]);
        $this->assertEqualsCanonicalizing(['Estimate visit', 'Office closed'], array_column($data['coming_up']['items'], 'title'));
        $this->assertNull($data['unpaid_invoices'], 'no invoice totals without the sales grant');
    }

    public function test_each_person_picks_their_own_world_clocks(): void
    {
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $other = User::factory()->create(['role' => UserRole::Staff]);

        $this->authenticate($crew);
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.world_clocks.zones', ['America/New_York', 'America/Los_Angeles']);
        $this->putJson('/api/v1/dashboard/clocks', ['zones' => ['Mars/Olympus']])->assertUnprocessable()->assertJsonValidationErrors('zones.0');
        $this->putJson('/api/v1/dashboard/clocks', ['zones' => ['Asia/Dhaka', 'Asia/Dhaka']])->assertUnprocessable();
        $this->putJson('/api/v1/dashboard/clocks', ['zones' => array_fill(0, 7, 'UTC')])->assertUnprocessable();
        $this->putJson('/api/v1/dashboard/clocks', ['zones' => ['Asia/Dhaka', 'Europe/London', 'America/New_York']])->assertOk()
            ->assertJsonPath('data.zones', ['Asia/Dhaka', 'Europe/London', 'America/New_York']);
        $this->getJson('/api/v1/dashboard')->assertJsonPath('data.world_clocks.zones.0', 'Asia/Dhaka');

        // Hiding the widget skips it; other people keep the default; an empty list resets.
        $this->putJson('/api/v1/dashboard/layout', ['order' => [], 'hidden' => ['world_clocks']])->assertOk();
        $this->getJson('/api/v1/dashboard')->assertJsonPath('data.world_clocks', null);
        $this->authenticate($other);
        $this->getJson('/api/v1/dashboard')->assertJsonPath('data.world_clocks.zones', ['America/New_York', 'America/Los_Angeles']);
        $this->authenticate($crew);
        $this->putJson('/api/v1/dashboard/clocks', ['zones' => []])->assertOk()->assertJsonPath('data.zones', ['America/New_York', 'America/Los_Angeles']);
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->putJson('/api/v1/dashboard/clocks', ['zones' => []])->assertForbidden();
    }
}
