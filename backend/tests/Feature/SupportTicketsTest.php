<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\SupportTicket;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SupportTicketsTest extends TestCase
{
    use RefreshDatabase;

    private const ROOT = '/api/v1/support/tickets';

    public function test_customer_ticket_is_private_to_its_contact_and_account(): void
    {
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $sameAccount = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $unrelated = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        $this->getJson(self::ROOT)->assertUnauthorized();
        $this->login($contact);
        $ticket = $this->postJson(self::ROOT, [
            'subject' => 'Permit date', 'message' => 'Can you confirm our inspection?',
            'contact_id' => $sameAccount->id, 'customer_account_id' => $unrelated->customer_account_id,
        ])->assertCreated()->assertJsonPath('data.status', 'open')->assertJsonMissingPath('data.contact')->json('data.id');

        $this->assertDatabaseHas('support_tickets', ['id' => $ticket, 'contact_id' => $contact->id, 'customer_account_id' => $account->id]);
        $this->getJson(self::ROOT)->assertOk()->assertJsonCount(1, 'data');
        $this->getJson(self::ROOT.'/'.$ticket)->assertOk()->assertJsonPath('replies.0.message', 'Can you confirm our inspection?');
        $this->patchJson(self::ROOT.'/'.$ticket, ['status' => 'closed'])->assertForbidden();
        $this->deleteJson(self::ROOT.'/'.$ticket, ['confirmation' => 'DELETE'])->assertForbidden();

        foreach ([$sameAccount, $unrelated] as $other) {
            $this->login($other);
            $this->getJson(self::ROOT)->assertOk()->assertJsonCount(0, 'data');
            $this->getJson(self::ROOT.'/'.$ticket)->assertNotFound();
            $this->postJson(self::ROOT.'/'.$ticket.'/replies', ['message' => 'Intruding'])->assertNotFound();
        }
        $this->assertDatabaseCount('support_replies', 1);
    }

    public function test_staff_find_a_ticket_by_subject_number_or_customer(): void
    {
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id, 'name' => 'Avery Stone', 'email' => 'avery@example.test']);
        $this->login($contact);
        $ticket = $this->postJson(self::ROOT, ['subject' => 'Permit date', 'message' => 'When?'])->assertCreated()->json('data.id');
        $this->login(User::factory()->create(['role' => UserRole::Admin]));
        foreach (['permit', (string) $ticket, '%23'.$ticket, 'Stone', 'avery@'] as $term) {
            $this->getJson(self::ROOT.'?q='.$term)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $ticket);
        }
        $this->getJson(self::ROOT.'?q=gutter')->assertOk()->assertJsonCount(0, 'data');
        // A customer's search never reaches past their own tickets.
        $this->login(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]));
        $this->getJson(self::ROOT.'?q=permit')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_staff_assignment_replies_status_and_trash_preserve_the_conversation(): void
    {
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $staff = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Support staff member']);
        $otherStaff = User::factory()->create(['role' => UserRole::Staff]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->login($contact);
        $ticket = $this->postJson(self::ROOT, ['subject' => 'Roof inspection', 'message' => 'What is the scheduled date?'])
            ->assertCreated()->json('data.id');
        $path = self::ROOT.'/'.$ticket;

        $this->login($staff);
        $this->postJson(self::ROOT, ['subject' => 'Ticket', 'message' => 'A test'])->assertForbidden();
        $this->getJson($path)->assertNotFound();

        $this->login($admin);
        $this->patchJson($path, ['status' => 'unsupported'])->assertUnprocessable();
        $this->patchJson($path, ['assignee_ids' => [$contact->id]])->assertUnprocessable();
        $this->patchJson($path, ['assignee_ids' => [$staff->id]])->assertOk()->assertJsonPath('data.assignees.0.id', $staff->id);

        $this->login($staff);
        $this->getJson(self::ROOT)->assertOk()->assertJsonCount(1, 'data');
        $this->patchJson($path, ['assignee_ids' => [$otherStaff->id]])->assertForbidden();
        $this->postJson($path.'/replies', ['message' => 'The inspection is Monday.'])->assertCreated();
        $this->getJson($path)->assertOk()->assertJsonPath('data.status', 'awaiting_customer');

        $this->login($contact);
        $this->getJson($path)->assertOk()->assertJsonPath('replies.1.author', 'Support team')->assertJsonMissingPath('data.assignees');
        $this->postJson($path.'/replies', ['message' => 'Thank you.'])->assertCreated();
        $this->getJson($path)->assertOk()->assertJsonPath('data.status', 'open');

        $this->login($staff);
        $this->patchJson($path, ['status' => 'closed'])->assertOk()->assertJsonPath('data.status', 'closed');
        $this->postJson($path.'/replies', ['message' => 'Closed conversation'])->assertUnprocessable();
        $this->deleteJson($path, ['confirmation' => 'DELETE'])->assertForbidden();

        $this->login($admin);
        $this->deleteJson($path, ['confirmation' => ' DELETE '])->assertUnprocessable();
        $this->deleteJson($path, ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSoftDeleted(SupportTicket::class, ['id' => $ticket]);
        $this->getJson($path)->assertNotFound();
        $this->assertDatabaseCount('support_replies', 3);
        $this->getJson('/api/v1/trash?type=support-ticket')->assertOk()->assertJsonPath('data.0.id', $ticket);
        $this->postJson('/api/v1/trash/support-ticket/'.$ticket.'/restore')->assertNoContent();
        $this->getJson($path)->assertOk()->assertJsonCount(3, 'replies')
            ->assertJsonPath('data.assignees.0.id', $staff->id)
            ->assertJsonPath('data.status', 'closed');
        $this->assertNotSoftDeleted(SupportTicket::class, ['id' => $ticket]);
    }

    public function test_several_staff_share_a_ticket_and_only_new_people_are_told(): void
    {
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        [$ana, $ben, $cy] = [User::factory()->create(['role' => UserRole::Staff, 'name' => 'Ana']), User::factory()->create(['role' => UserRole::Staff, 'name' => 'Ben']), User::factory()->create(['role' => UserRole::Staff, 'name' => 'Cy'])];
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $told = fn (User $person, string $kind) => CrmNotification::query()->where('user_id', $person->id)->where('kind', $kind)->count();

        $this->login($admin);
        $id = $this->postJson(self::ROOT, ['subject' => 'Leak', 'message' => 'Called in.', 'contact_id' => $contact->id, 'assignee_ids' => [$ben->id, $ana->id]])
            ->assertCreated()->json('data.id');
        $path = self::ROOT.'/'.$id;
        $this->assertSame(['Ana', 'Ben'], array_column($this->getJson($path)->json('data.assignees'), 'name'));
        $this->patchJson($path, ['assignee_ids' => [$ana->id, $ana->id]])->assertUnprocessable();
        $this->patchJson($path, ['assignee_ids' => [$ana->id, $ben->id, $cy->id]])->assertOk()->assertJsonCount(3, 'data.assignees');
        $this->assertSame([1, 1, 1], [$told($ana, 'ticket.assigned'), $told($ben, 'ticket.assigned'), $told($cy, 'ticket.assigned')]);

        // Each of them sees it, answers it and hears the customer; somebody taken off no longer does.
        $this->patchJson($path, ['assignee_ids' => [$ana->id, $ben->id]])->assertOk();
        foreach ([$ana, $ben] as $person) {
            $this->login($person);
            $this->getJson(self::ROOT)->assertJsonCount(1, 'data');
            $this->patchJson($path, ['priority' => 'high'])->assertOk()->assertJsonCount(2, 'data.assignees');
        }
        $this->login($cy);
        $this->getJson($path)->assertNotFound();
        $this->login($contact);
        $this->getJson($path)->assertJsonMissingPath('data.assignees');
        $this->postJson($path.'/replies', ['message' => 'Any news?'])->assertCreated();
        $this->assertSame([1, 1, 0], [$told($ana, 'ticket.reply'), $told($ben, 'ticket.reply'), $told($cy, 'ticket.reply')]);

        $this->login($admin);
        $this->patchJson($path, ['status' => 'open'])->assertOk()->assertJsonCount(2, 'data.assignees');
        $this->patchJson($path, ['assignee_ids' => []])->assertOk()->assertJsonCount(0, 'data.assignees');
    }

    private function login(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('support-suite')->plainTextToken);
    }
}
