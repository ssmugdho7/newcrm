<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\CustomerGroup;
use App\Models\Lead;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CustomerGroupsTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    public function test_customer_managers_keep_groups_and_only_they_change_them(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::CUSTOMERS_MANAGE]]);
        $projects = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $plain = User::factory()->create(['role' => UserRole::Staff]);

        $this->authenticate($manager);
        $vip = $this->postJson('/api/v1/customer-groups', ['name' => 'VIP'])->assertCreated()->json('data');
        $this->postJson('/api/v1/customer-groups', ['name' => 'VIP'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->putJson("/api/v1/customer-groups/{$vip['id']}", ['name' => 'VIP homeowners'])->assertOk()->assertJsonPath('data.name', 'VIP homeowners');

        $this->authenticate($projects);
        $this->getJson('/api/v1/customer-groups')->assertOk()->assertJsonPath('data.0.name', 'VIP homeowners');
        $this->postJson('/api/v1/customer-groups', ['name' => 'Nope'])->assertForbidden();
        $this->authenticate($plain);
        $this->getJson('/api/v1/customer-groups')->assertForbidden();
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->getJson('/api/v1/customer-groups')->assertForbidden();

        $customer = CustomerAccount::factory()->create();
        $this->authenticate($manager);
        $this->deleteJson("/api/v1/customer-groups/{$vip['id']}", ['confirmation' => 'delete'])->assertUnprocessable();
        $this->putJson("/api/v1/customers/{$customer->id}/assignments", ['group_ids' => [$vip['id']], 'manager_ids' => []])->assertOk();
        $this->deleteJson("/api/v1/customer-groups/{$vip['id']}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertModelExists($customer);
        $this->assertSame(0, DB::table('customer_group_members')->count());
    }

    public function test_the_customer_form_sets_the_groups_and_leaves_them_alone_when_they_are_not_on_it(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::CUSTOMERS_MANAGE]]);
        [$roofing, $repeat] = [CustomerGroup::create(['name' => 'Roofing']), CustomerGroup::create(['name' => 'Repeat customers'])];
        $groups = fn (int $customer): array => $this->getJson("/api/v1/customers/{$customer}")->assertOk()->json('data.groups.*.name');
        $this->authenticate($manager);

        // A name is all a customer needs.
        $plain = $this->postJson('/api/v1/customers', ['name' => 'Only a name'])->assertCreated()->json('data.id');
        $this->assertSame([], $groups($plain));
        $this->postJson('/api/v1/customers', ['name' => 'Harbor Homes', 'group_ids' => [$roofing->id, 999]])->assertUnprocessable()->assertJsonValidationErrors('group_ids.1');
        $this->assertDatabaseMissing('customer_accounts', ['name' => 'Harbor Homes']);

        $harbor = $this->postJson('/api/v1/customers', ['name' => 'Harbor Homes', 'group_ids' => [$roofing->id]])->assertCreated()->json('data.id');
        $this->assertSame(['Roofing'], $groups($harbor));
        $this->patchJson("/api/v1/customers/{$harbor}", ['name' => 'Harbor Homes LLC'])->assertOk()->assertJsonPath('data.name', 'Harbor Homes LLC');
        $this->assertSame(['Roofing'], $groups($harbor));
        $this->patchJson("/api/v1/customers/{$harbor}", ['name' => 'Harbor Homes LLC', 'group_ids' => [$repeat->id]])->assertOk();
        $this->assertSame(['Repeat customers'], $groups($harbor));
        $this->patchJson("/api/v1/customers/{$harbor}", ['name' => 'Harbor Homes LLC', 'group_ids' => []])->assertOk();
        $this->assertSame([], $groups($harbor));

        $lead = Lead::factory()->create();
        $converted = $this->postJson("/api/v1/leads/{$lead->id}/conversion", ['name' => 'Dana Reyes', 'group_ids' => [$roofing->id, $repeat->id]])->assertCreated()->json('data.id');
        $this->assertEqualsCanonicalizing(['Roofing', 'Repeat customers'], $groups($converted));
    }

    public function test_account_managers_are_assigned_notified_once_and_filter_the_list(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $dana = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Dana']);
        $eli = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Eli']);
        $gone = User::factory()->create(['role' => UserRole::Staff, 'disabled_at' => now()]);
        $contact = User::factory()->create(['role' => UserRole::Customer]);
        $group = CustomerGroup::create(['name' => 'Roofing']);
        [$harbor, $other] = CustomerAccount::factory()->count(2)->create();
        $url = "/api/v1/customers/{$harbor->id}/assignments";

        $this->authenticate($admin);
        $this->putJson($url, ['group_ids' => [$group->id], 'manager_ids' => [$gone->id]])->assertUnprocessable()->assertJsonValidationErrors('manager_ids.0');
        $this->putJson($url, ['group_ids' => [], 'manager_ids' => [$contact->id]])->assertUnprocessable()->assertJsonValidationErrors('manager_ids.0');
        $this->putJson($url, ['group_ids' => [$group->id], 'manager_ids' => [$dana->id]])->assertOk()
            ->assertJsonPath('data.groups.0.name', 'Roofing')->assertJsonPath('data.managers.0.name', 'Dana');
        DB::table('customer_managers')->where('user_id', $dana->id)->update(['assigned_at' => '2024-01-01 00:00:00']);
        $this->putJson($url, ['group_ids' => [$group->id], 'manager_ids' => [$dana->id, $eli->id]])->assertOk()->assertJsonCount(2, 'data.managers');

        // Dana keeps the first assignment date and is told once; Eli is told when added.
        $this->assertSame('2024-01-01 00:00:00', (string) DB::table('customer_managers')->where('user_id', $dana->id)->value('assigned_at'));
        $this->assertSame(1, CrmNotification::where('user_id', $dana->id)->where('kind', 'customer.manager')->count());
        $this->assertSame(1, CrmNotification::where('user_id', $eli->id)->count());

        $this->getJson("/api/v1/customers?manager={$eli->id}")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $harbor->id);
        $this->getJson("/api/v1/customers?group={$group->id}")->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/customers/{$other->id}")->assertOk()->assertJsonPath('data.managers', []);

        $this->putJson($url, ['group_ids' => [], 'manager_ids' => [$eli->id]])->assertOk()->assertJsonPath('data.groups', []);
        $this->assertSame([$eli->id], DB::table('customer_managers')->pluck('user_id')->all());

        $this->authenticate(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        $this->putJson($url, ['group_ids' => [], 'manager_ids' => []])->assertForbidden();
    }
}
