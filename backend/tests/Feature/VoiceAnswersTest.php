<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\Lead;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\Task;
use App\Models\User;
use App\Models\Vendor;
use App\Support\ModuleLock;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** The numbers behind spoken answers ("how much came in this month?"). The sentences are made in the browser. */
class VoiceAnswersTest extends TestCase
{
    use RefreshDatabase;

    private CustomerAccount $morgan;

    private CustomerAccount $parker;

    protected function setUp(): void
    {
        parent::setUp();
        ModuleLock::change('voice', true, null);
        // Monday morning in New York.
        $this->travelTo(CarbonImmutable::parse('2026-12-28 14:00:00', 'UTC'));
        $this->morgan = CustomerAccount::factory()->create(['name' => 'Morgan Household']);
        $this->parker = CustomerAccount::factory()->create(['name' => 'Parker Household']);
    }

    /** @param list<string> $grants */
    private function signIn(array $grants = [], UserRole $role = UserRole::Staff): User
    {
        $user = User::factory()->create(['role' => $role, 'permissions' => $grants, 'customer_account_id' => $role === UserRole::Customer ? $this->morgan->id : null]);
        Sanctum::actingAs($user);

        return $user;
    }

    /** @return array<string, mixed> */
    private function ask(string $about, ?string $period = null, ?string $name = null, ?int $customer = null): array
    {
        return $this->getJson('/api/v1/voice/answers?'.http_build_query(array_filter(['about' => $about, 'period' => $period, 'name' => $name, 'customer' => $customer])))->assertOk()->json('data');
    }

    /** @return array<string, mixed> */
    private function reach(string $kind, int $id): array
    {
        return $this->getJson("/api/v1/voice/answers?about=contact&kind=$kind&id=$id")->assertOk()->json('data');
    }

    private function vendor(array $more): Vendor
    {
        return Vendor::query()->forceCreate($more + ['type' => 'supplier', 'active' => true, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id]);
    }

    private function invoice(CustomerAccount $for, int $cents, string $issued, string $due, string $status = 'published'): SalesDocument
    {
        return SalesDocument::query()->forceCreate([
            'kind' => 'invoice', 'status' => $status, 'title' => 'Roof', 'items' => [['description' => 'Roof', 'quantity' => 1, 'unit_cents' => $cents]], 'customer_account_id' => $for->id, 'issue_date' => $issued, 'due_date' => $due,
            'subtotal_cents' => $cents, 'total_cents' => $cents, 'paid_cents' => 0, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id,
        ]);
    }

    private function pay(SalesDocument $invoice, int $cents, string $on, string $method = 'check'): void
    {
        SalesPayment::query()->forceCreate(['sales_document_id' => $invoice->id, 'amount_cents' => $cents, 'paid_on' => $on, 'method' => $method, 'recorded_by' => $invoice->created_by]);
        $invoice->forceFill(['paid_cents' => $invoice->paid_cents + $cents])->save();
    }

    private function spend(string $title, int $cents, string $on, string $category = 'materials', ?string $vendor = null): void
    {
        Expense::query()->forceCreate(['title' => $title, 'amount_cents' => $cents, 'spent_on' => $on, 'category' => $category, 'vendor' => $vendor, 'recorded_by' => User::factory()->create(['role' => UserRole::Admin])->id]);
    }

    public function test_money_that_came_in_went_out_and_is_still_owed(): void
    {
        $this->signIn([Permissions::SALES_VIEW]);
        $first = $this->invoice($this->morgan, 500000, '2026-11-20', '2026-12-10');
        $second = $this->invoice($this->parker, 200000, '2026-12-15', '2027-01-15');
        $this->invoice($this->parker, 999900, '2026-12-20', '2027-01-20', 'draft');
        $this->pay($first, 100000, '2026-11-25');
        $this->pay($first, 150000, '2026-12-05');
        $this->pay($second, 50000, '2026-12-28');
        // A credit note put on an invoice is no money.
        $this->pay($second, 20000, '2026-12-28', SalesPayment::CREDIT);
        $this->spend('Shingles', 60000, '2026-12-03');
        $this->spend('Gas for the van', 5000, '2026-12-04', 'fuel', 'Shell');
        $this->spend('Nails', 1000, '2026-11-04');

        $month = $this->ask('received', 'this_month');
        $this->assertSame([2, 200000, ['2026-12-01', '2026-12-31']], [$month['count'], $month['cents'], $month['days']]);
        $this->assertSame(['count' => 1, 'cents' => 100000], $month['before']);
        $this->assertSame(['Parker Household', 'Morgan Household'], array_column($month['rows'], 'title'));
        $this->assertSame(50000, $this->ask('received', 'today')['cents']);
        $this->assertSame(0, $this->ask('received', 'yesterday')['cents']);
        $this->assertSame(250000, $this->ask('received', 'this_year', 'morgan')['cents']);
        $this->assertSame(100000, $this->ask('received', 'month_11')['cents']);

        $this->assertSame([1, 200000], [$this->ask('invoiced', 'this_month')['count'], $this->ask('invoiced', 'this_month')['cents']]);

        $owed = $this->ask('owed');
        $this->assertSame([2, 380000, 1, 250000, 2], [$owed['count'], $owed['cents'], $owed['late'], $owed['late_cents'], $owed['people']]);
        $this->assertSame([['Morgan Household', 250000], ['Parker Household', 130000]], array_map(fn (array $row): array => [$row['title'], $row['cents']], $owed['rows']));
        $late = $this->ask('overdue');
        $this->assertSame([1, 250000, $first->id], [$late['count'], $late['cents'], $late['rows'][0]['id']]);

        $spent = $this->ask('spent', 'this_month');
        $this->assertSame([2, 65000, 1000], [$spent['count'], $spent['cents'], $spent['before']['cents']]);
        $this->assertSame(['category', 60000], [$spent['rows'][0]['kind'], $spent['rows'][0]['cents']]);
        $gas = $this->ask('spent', 'this_month', 'gasoline|gas');
        $this->assertSame([5000, 'Gas for the van'], [$gas['cents'], $gas['rows'][0]['title']]);

        $profit = $this->ask('profit', 'this_month');
        $this->assertSame([135000, 200000, 65000, 99000], [$profit['cents'], $profit['in_cents'], $profit['out_cents'], $profit['before']['cents']]);
        $this->assertSame(['Morgan Household', 'Parker Household'], array_column($this->ask('best', 'this_year')['rows'], 'title'));

        $business = $this->ask('business', 'this_month');
        $this->assertSame(['received', 'invoiced', 'spent', 'leads', 'overdue'], array_keys($business['parts']));
    }

    public function test_a_name_is_found_the_way_it_was_heard(): void
    {
        $this->signIn([Permissions::SALES_VIEW]);
        $this->invoice($this->morgan, 500000, '2026-11-20', '2026-12-10');
        $this->invoice($this->parker, 200000, '2026-12-15', '2027-01-15');

        $this->assertSame([[$this->morgan->id], 500000], [array_column($this->ask('owed', null, 'Morgen')['who'], 'id'), $this->ask('owed', null, 'Morgen')['cents']]);
        // Several, or nobody: then there are no numbers yet.
        $both = $this->ask('owed', null, 'household');
        $this->assertSame([['Morgan Household', 'Parker Household'], 0], [array_column($both['who'], 'name'), $both['count']]);
        $this->assertSame([[], 0], [$this->ask('owed', null, 'Zimmerman')['who'], $this->ask('owed', null, 'Zimmerman')['count']]);
        // The whole name counts for one, also when another begins the same.
        CustomerAccount::factory()->create(['name' => 'Morgan Household LLC']);
        $this->assertSame([$this->morgan->id], array_column($this->ask('owed', null, 'morgan household')['who'], 'id'));
        // Two with the very same name: the phone number tells them apart, and the one they pick counts from then on.
        $this->parker->forceFill(['phone' => '(813) 555-0142'])->save();
        $twin = CustomerAccount::factory()->create(['name' => 'Parker Household', 'phone' => '(813) 555-0177']);
        $this->invoice($twin, 30000, '2026-12-16', '2027-01-16');
        $this->assertSame([[$this->parker->id, '(813) 555-0142'], [$twin->id, '(813) 555-0177']], array_map(fn (array $one): array => [$one['id'], $one['detail']], $this->ask('owed', null, 'Parker Household')['who']));
        $this->assertSame([[$twin->id], 30000], [array_column($this->ask('owed', null, 'Parker Household', $twin->id)['who'], 'id'), $this->ask('owed', null, 'Parker Household', $twin->id)['cents']]);
        $this->assertSame([[], 0], [$this->ask('owed', null, 'Parker Household', 999999)['who'], $this->ask('owed', null, 'Parker Household', 999999)['count']]);
        // What somebody says is never a pattern.
        $this->assertSame([], $this->ask('owed', null, '%')['who']);
    }

    public function test_how_to_reach_somebody(): void
    {
        $this->signIn([Permissions::CUSTOMERS_MANAGE, Permissions::LEADS_VIEW_ALL, Permissions::PURCHASING_VIEW]);
        $person = fn (CustomerAccount $at, string $name, string $email, ?string $phone = null): User => tap(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $at->id, 'name' => $name, 'email' => $email]),
            fn (User $user) => $user->forceFill(['contact_phone' => $phone])->save());
        $person($this->parker, 'Sam Parker', 'sam@example.com');
        $jamie = $person($this->parker, 'Jamie Reed', 'jamie@example.com', '(813) 555-0143');
        $this->parker->forceFill(['phone' => '(813) 555-0142', 'service_address' => "12 Oak Street\nTampa, FL 33602", 'primary_contact_id' => $jamie->id])->save();

        // The customer first, then the people there, the one to call first at the top.
        $parker = $this->ask('contact', null, 'parker');
        $this->assertSame([['id' => $this->parker->id, 'kind' => 'customer', 'name' => 'Parker Household', 'detail' => null]], $parker['who']);
        $this->assertSame(['Parker Household', 'Jamie Reed', 'Sam Parker'], array_column($parker['rows'], 'title'));
        $this->assertSame(['(813) 555-0142', null, '12 Oak Street, Tampa, FL 33602'], [$parker['rows'][0]['phone'], $parker['rows'][0]['email'], $parker['rows'][0]['address']]);
        // Somebody who works there has their own numbers, and the way to the record is the customer's.
        $one = $this->ask('contact', null, 'jamie reed');
        $this->assertSame([[$jamie->id, 'contact', 'Parker Household'], 1], [[$one['who'][0]['id'], $one['who'][0]['kind'], $one['who'][0]['detail']], count($one['rows'])]);
        $this->assertSame([$this->parker->id, '(813) 555-0143', 'jamie@example.com'], [$one['rows'][0]['id'], $one['rows'][0]['phone'], $one['rows'][0]['email']]);

        // Several of that name, of any kind: they say which one, and that one counts from then on.
        $lead = Lead::factory()->create(['name' => 'Parker Jones', 'phone' => '(813) 555-0190', 'email' => 'jones@example.com', 'city' => 'Miami']);
        Lead::factory()->create(['name' => 'Parker Spam', 'junk_at' => now()]);
        $before = Lead::factory()->create(['name' => 'Parker Before']);
        $this->morgan->forceFill(['source_lead_id' => $before->id])->save();
        $vendor = $this->vendor(['name' => 'Parker Supplies', 'contact_name' => 'Alex Stone', 'phone' => '(813) 555-0111']);
        $all = $this->ask('contact', null, 'Parker');
        $this->assertSame([['customer', 'Parker Household'], ['lead', 'Parker Jones'], ['vendor', 'Parker Supplies']], array_map(fn (array $who): array => [$who['kind'], $who['name']], $all['who']));
        $this->assertSame([0, []], [$all['count'], $all['rows']]);
        $this->assertSame(['(813) 555-0190', 'Miami'], [$this->reach('lead', $lead->id)['rows'][0]['phone'], $this->reach('lead', $lead->id)['rows'][0]['address']]);
        $this->assertSame([$vendor->id, '(813) 555-0111'], [$this->ask('contact', null, 'Alex Stone')['rows'][0]['id'], $this->ask('contact', null, 'Alex Stone')['rows'][0]['phone']]);
        // Heard with other letters, nobody at all, and never a pattern.
        $this->assertSame(['Morgan Household'], array_column($this->ask('contact', null, 'Morgen')['who'], 'name'));
        $this->assertSame([[], []], [$this->ask('contact', null, 'Zimmerman')['who'], $this->ask('contact', null, '%')['who']]);
        // A customer who is one person is not on their own card twice.
        $person(CustomerAccount::factory()->create(['name' => 'Robin Lane']), 'Robin Lane', 'robin@example.com', '(813) 555-0166');
        $robin = $this->ask('contact', null, 'robin lane')['rows'];
        $this->assertSame([1, '(813) 555-0166', 'robin@example.com'], [count($robin), $robin[0]['phone'], $robin[0]['email']]);

        foreach (['', '&name=', '&name=Parker&id=1', '&name=Parker&id=1&kind=robot'] as $wrong) {
            $this->getJson("/api/v1/voice/answers?about=contact$wrong")->assertUnprocessable();
        }
    }

    public function test_nobody_hears_the_number_of_a_record_they_may_not_open(): void
    {
        $this->parker->forceFill(['phone' => '(813) 555-0142'])->save();
        $person = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->parker->id, 'name' => 'Sam Parker']);
        $lead = Lead::factory()->create(['name' => 'Parker Jones', 'phone' => '(813) 555-0190']);
        $vendor = $this->vendor(['name' => 'Parker Supplies']);

        $me = $this->signIn();
        $this->assertSame([], $this->ask('contact', null, 'Parker')['who']);
        foreach ([['customer', $this->parker->id], ['contact', $person->id], ['lead', $lead->id], ['vendor', $vendor->id]] as [$kind, $id]) {
            $this->assertSame([[], []], [$this->reach($kind, $id)['who'], $this->reach($kind, $id)['rows']]);
        }
        // Their own lead.
        $lead->assignees()->attach($me->id);
        $this->assertSame(['Parker Jones'], array_column($this->ask('contact', null, 'Parker')['who'], 'name'));
        $this->signIn(role: UserRole::Customer);
        $this->getJson('/api/v1/voice/answers?about=contact&name=Parker')->assertForbidden();
    }

    public function test_colleagues_are_found_by_name_and_their_own_phone_stays_private(): void
    {
        $colleague = fn (string $name, array $more = []): User => tap(User::factory()->create(['role' => UserRole::Staff, 'name' => $name, 'email' => str_replace(' ', '.', strtolower($name)).'@example.com']),
            fn (User $user) => $user->forceFill($more)->save());
        $nadia = $colleague('Nadia Ferdousi', ['direct_number' => '+18135550171', 'call_phone' => '+18135550199']);
        $colleague('Bruno Castellanos', ['call_phone' => '+18135550198']);
        $colleague('Nadia Former', ['direct_number' => '+18135550172', 'disabled_at' => now()]);

        $this->signIn(role: UserRole::Admin);
        $found = $this->ask('contact', null, 'nadia');
        $this->assertSame([[$nadia->id, 'staff', 'Nadia Ferdousi']], array_map(fn (array $who): array => [$who['id'], $who['kind'], $who['name']], $found['who']));
        $this->assertSame(['(813) 555-0171', 'nadia.ferdousi@example.com'], [$found['rows'][0]['phone'], $found['rows'][0]['email']]);
        // As browsers write such a name down, with the words cut in other places.
        foreach (['Nadia for dosey', 'nadi a ferdowsi', 'Nadya Ferdousi', 'Natalia Ferdousi'] as $heard) {
            $this->assertSame(['Nadia Ferdousi'], array_column($this->ask('contact', null, $heard)['who'], 'name'), $heard);
        }
        // Without a direct line there is no number to give, also when they keep one of their own.
        $this->assertSame([null, 'bruno.castellanos@example.com'], [$this->ask('contact', null, 'Bruno Castellanos')['rows'][0]['phone'], $this->ask('contact', null, 'Bruno Castellanos')['rows'][0]['email']]);

        // A customer comes before a colleague with the same first name, but not before the colleague's whole name.
        $colleague('Parker Stone', ['direct_number' => '+18135550173']);
        $this->assertSame(['Parker Household'], array_column($this->ask('contact', null, 'Parker')['who'], 'name'));
        $this->assertSame(['Parker Stone'], array_column($this->ask('contact', null, 'parker stone')['who'], 'name'));

        // Others hear of a direct line when they may use the phone, and of nobody's address.
        $this->signIn([Permissions::PHONE_USE]);
        $line = $this->ask('contact', null, 'Nadia Ferdousi')['rows'];
        $this->assertSame(['(813) 555-0171', null], [$line[0]['phone'], $line[0]['email']]);
        $this->assertSame([], $this->ask('contact', null, 'Bruno Castellanos')['who']);
        $this->signIn();
        $this->assertSame([[], []], [$this->ask('contact', null, 'Nadia Ferdousi')['who'], $this->reach('staff', $nadia->id)['rows']]);
    }

    public function test_the_day_has_what_this_person_may_see(): void
    {
        $me = $this->signIn();
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $visit = fn (string $title, string $at, User $by) => Appointment::query()->forceCreate(['title' => $title, 'status' => 'scheduled', 'starts_at' => $at, 'ends_at' => CarbonImmutable::parse($at)->addHour(), 'created_by' => $by->id]);
        $visit('Measure the roof', '2026-12-28 19:00:00', $me);
        // Nine in the evening in New York: still today there, and tomorrow in UTC.
        $visit('Call the owner', '2026-12-29 02:00:00', $me);
        $visit('Not mine', '2026-12-28 20:00:00', $other);
        $mine = Task::query()->create(['name' => 'Order shingles', 'due_on' => '2026-12-28']);
        $late = Task::query()->create(['name' => 'Send photos', 'due_on' => '2026-12-20']);
        $mine->assignees()->attach($me->id);
        $late->assignees()->attach($me->id);
        Lead::factory()->create(['created_by' => $me->id, 'created_at' => '2026-12-28 13:00:00']);
        Lead::factory()->create(['created_by' => $me->id, 'created_at' => '2026-12-26 13:00:00']);

        $day = $this->ask('day');
        // No word about money for somebody without that grant.
        $this->assertSame(['appointments', 'tasks', 'leads'], array_keys($day['parts']));
        $this->assertSame(['Measure the roof', 'Call the owner'], array_column($day['parts']['appointments']['rows'], 'title'));
        $this->assertSame([2, 1, 1], [$day['parts']['tasks']['count'], $day['parts']['tasks']['today'], $day['parts']['tasks']['late']]);
        $this->assertSame(1, $day['parts']['leads']['count']);
        $this->assertSame(0, $this->ask('appointments', 'tomorrow')['count']);
        $this->assertSame(['2026-12-28', '2027-01-03'], $this->ask('leads', 'this_week')['days']);
    }

    public function test_only_people_with_the_grant_hear_the_numbers(): void
    {
        $url = '/api/v1/voice/answers?about=';
        $this->getJson($url.'leads')->assertUnauthorized();
        $this->signIn(role: UserRole::Customer);
        $this->getJson($url.'leads')->assertForbidden();

        $this->signIn();
        foreach (['received', 'invoiced', 'owed', 'overdue', 'spent', 'profit', 'estimates', 'best', 'business', 'customers'] as $about) {
            $this->getJson($url.$about)->assertForbidden();
        }
        foreach (['leads', 'appointments', 'tasks', 'projects', 'tickets', 'contact&name=Morgan', 'day'] as $about) {
            $this->getJson($url.$about)->assertOk();
        }
        // They hear of no customer they do not work for.
        $this->assertSame([], $this->ask('projects', null, 'Morgan')['who']);

        $this->signIn([Permissions::SALES_VIEW]);
        foreach (['received', 'owed', 'estimates', 'best', 'business'] as $about) {
            $this->getJson($url.$about)->assertOk();
        }
        foreach (['salaries', ''] as $about) {
            $this->getJson($url.$about)->assertUnprocessable();
        }
        foreach (['someday', 'month_13', 'last_9999_days', "today' or 1=1"] as $period) {
            $this->getJson($url.'leads&period='.urlencode($period))->assertUnprocessable();
        }
    }

    public function test_a_running_month_is_compared_with_the_same_days_of_the_month_before(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-10 14:00:00', 'UTC'));
        $this->signIn([Permissions::SALES_VIEW]);
        $invoice = $this->invoice($this->morgan, 900000, '2026-10-01', '2026-10-31');
        $this->pay($invoice, 10000, '2026-11-05');
        $this->pay($invoice, 70000, '2026-11-25');
        $this->pay($invoice, 20000, '2026-12-08');

        $this->assertSame([20000, 10000], [$this->ask('received', 'this_month')['cents'], $this->ask('received', 'this_month')['before']['cents']]);
        $this->assertSame([80000, 0], [$this->ask('received', 'last_month')['cents'], $this->ask('received', 'last_month')['before']['cents']]);
        $this->assertSame(['2026-12-04', '2026-12-10'], $this->ask('received', 'last_7_days')['days']);
        $this->assertSame(['2026-12-11', '2026-12-11'], $this->ask('received', 'weekday_5')['days']);
        $this->assertSame(['2025-01-01', '2025-12-31'], $this->ask('received', 'last_year')['days']);
    }
}
