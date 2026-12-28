<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SupportDepartment;
use App\Models\SupportTicket;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class SupportDepartmentsTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_administrators_manage_departments_and_customers_only_see_visible_names(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $tech = User::factory()->create(['role' => UserRole::Staff]);
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        $this->as($tech);
        $this->postJson('/api/v1/support/departments', ['name' => 'Roofing'])->assertForbidden();

        $this->as($admin);
        $this->postJson('/api/v1/support/departments', ['name' => 'Roofing', 'member_ids' => [$contact->id]])->assertJsonValidationErrors('member_ids.0');
        $roofing = $this->postJson('/api/v1/support/departments', ['name' => 'Roofing', 'email' => 'roof@example.test', 'member_ids' => [$tech->id]])
            ->assertCreated()->assertJsonPath('data.members.0.name', $tech->name)->json('data.id');
        $this->postJson('/api/v1/support/departments', ['name' => 'Roofing'])->assertJsonValidationErrors('name');
        $billing = $this->postJson('/api/v1/support/departments', ['name' => 'Billing (internal)', 'hidden_from_customers' => true])->assertCreated()->json('data.id');

        $this->as($contact);
        $this->getJson('/api/v1/support/departments')->assertOk()->assertExactJson(['data' => [['id' => $roofing, 'name' => 'Roofing']]]);
        $this->postJson('/api/v1/support/tickets', ['subject' => 'Bill question', 'message' => 'Hi', 'support_department_id' => $billing])
            ->assertJsonValidationErrors('support_department_id');

        $this->as($tech);
        $this->getJson('/api/v1/support/departments')->assertOk()->assertJsonPath('data.1.members.0.id', $tech->id)->assertJsonPath('data.0.hidden_from_customers', true);

        $this->as($admin);
        $this->patchJson("/api/v1/support/departments/{$roofing}", ['name' => 'Roofing and gutters', 'member_ids' => []])->assertOk()->assertJsonPath('data.members', []);
        $this->deleteJson("/api/v1/support/departments/{$billing}")->assertJsonValidationErrors('confirmation');
        $this->deleteJson("/api/v1/support/departments/{$billing}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseMissing('support_departments', ['id' => $billing]);
    }

    public function test_a_new_name_alone_leaves_the_rest_of_a_department_as_it_was(): void
    {
        $this->as(User::factory()->create(['role' => UserRole::Admin]));
        $tech = User::factory()->create(['role' => UserRole::Staff]);
        $id = $this->postJson('/api/v1/support/departments', ['name' => 'Roofing', 'email' => 'roof@example.test', 'hidden_from_customers' => true, 'member_ids' => [$tech->id],
            'mail_enabled' => true, 'imap_host' => 'mail.example.test', 'imap_username' => 'roof', 'imap_password' => 'S3cret-pass'])->assertCreated()->json('data.id');

        $this->patchJson("/api/v1/support/departments/{$id}", ['name' => 'Roofs and gutters'])->assertOk()
            ->assertJsonPath('data.name', 'Roofs and gutters')->assertJsonPath('data.email', 'roof@example.test')->assertJsonPath('data.hidden_from_customers', true)
            ->assertJsonPath('data.members.0.id', $tech->id)->assertJsonPath('data.mail.enabled', true)->assertJsonPath('data.mail.host', 'mail.example.test')->assertJsonPath('data.mail.password_set', true);
        // The form sends everything, so what is emptied there goes.
        $this->patchJson("/api/v1/support/departments/{$id}", ['name' => 'Roofs and gutters', 'email' => null, 'hidden_from_customers' => false, 'member_ids' => [], 'mail_enabled' => false])->assertOk()
            ->assertJsonPath('data.email', null)->assertJsonPath('data.hidden_from_customers', false)->assertJsonPath('data.members', [])->assertJsonPath('data.mail.enabled', false);
    }

    public function test_department_members_see_work_and_hear_about_its_tickets_and_nobody_else_does(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $roofer = User::factory()->create(['role' => UserRole::Staff]);
        $painter = User::factory()->create(['role' => UserRole::Staff]);
        $roofing = SupportDepartment::query()->create(['name' => 'Roofing']);
        $roofing->members()->attach($roofer);
        $painting = SupportDepartment::query()->create(['name' => 'Painting']);
        $painting->members()->attach($painter);

        $this->as($contact);
        $id = $this->postJson('/api/v1/support/tickets', ['subject' => 'Leak by the chimney', 'message' => 'Water after rain', 'support_department_id' => $roofing->id])
            ->assertCreated()->assertJsonPath('data.department.name', 'Roofing')->json('data.id');
        $this->assertSame(1, DB::table('crm_notifications')->where('user_id', $roofer->id)->count());
        $this->assertSame(0, DB::table('crm_notifications')->where('user_id', $painter->id)->count());

        $this->as($roofer);
        $this->getJson('/api/v1/support/tickets')->assertOk()->assertJsonPath('data.0.id', $id);
        $this->getJson("/api/v1/support/tickets?department={$painting->id}")->assertOk()->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/support/tickets/{$id}/replies", ['message' => 'We will look Tuesday'])->assertCreated();
        $this->patchJson("/api/v1/support/tickets/{$id}", ['status' => 'closed'])->assertOk();
        // Moving a ticket between departments is for support managers.
        $this->patchJson("/api/v1/support/tickets/{$id}", ['support_department_id' => $painting->id])->assertForbidden();

        $this->as($painter);
        $this->getJson('/api/v1/support/tickets')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/support/tickets/{$id}")->assertNotFound();

        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->as($admin);
        $this->patchJson("/api/v1/support/tickets/{$id}", ['support_department_id' => $painting->id])->assertOk()->assertJsonPath('data.department.name', 'Painting');
        $this->as($roofer);
        $this->getJson("/api/v1/support/tickets/{$id}")->assertNotFound();
        $this->as($painter);
        $this->getJson("/api/v1/support/tickets/{$id}")->assertOk();

        // Deleting the department keeps the ticket, without a department.
        $painting->delete();
        $this->assertNull(SupportTicket::query()->find($id)->support_department_id);
    }
}
