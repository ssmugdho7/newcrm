<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;
use App\Notifications\AgreementCommentMail;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class AgreementCommentTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function guest(): void
    {
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
    }

    /** @param array<string, mixed> $values */
    private function agreement(User $author, array $values): Agreement
    {
        $agreement = new Agreement;
        $agreement->forceFill($values + ['created_by' => $author->id, 'title' => 'Roof', 'content' => 'Scope', 'status' => 'sent'])->save();

        return $agreement;
    }

    public function test_staff_and_the_customer_talk_on_a_contract_from_the_portal(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $other = CustomerAccount::factory()->create();
        $sales = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Sam Sales', 'permissions' => [Permissions::SALES_MANAGE]]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $outsider = User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $buyer = User::factory()->create(['role' => UserRole::Customer, 'name' => 'Hana Harbor', 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::CONTRACTS]]);
        $site = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::PROJECTS]]);
        $stranger = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $other->id, 'portal_permissions' => PortalPermissions::keys()]);
        $contract = $this->agreement($sales, ['kind' => 'contract', 'customer_account_id' => $account->id]);
        $draft = $this->agreement($sales, ['kind' => 'contract', 'customer_account_id' => $account->id, 'status' => 'draft']);

        $this->as($sales);
        $this->postJson("/api/v1/agreements/{$contract->id}/comments", ['body' => '  '])->assertUnprocessable()->assertJsonValidationErrors('body');
        $first = $this->postJson("/api/v1/agreements/{$contract->id}/comments", ['body' => ' Can we start Monday? '])->assertCreated()
            ->assertJsonPath('data.body', 'Can we start Monday?')->assertJsonPath('data.author', 'Sam Sales')
            ->assertJsonPath('data.from_customer', false)->assertJsonPath('data.can_delete', true)->json('data.id');
        Notification::assertSentTo($buyer, AgreementCommentMail::class, fn (AgreementCommentMail $mail): bool => str_contains($mail->toMail($buyer)->actionUrl, $contract->publicPath()));
        Notification::assertNotSentTo($site, AgreementCommentMail::class);
        $this->postJson("/api/v1/agreements/{$draft->id}/comments", ['body' => 'Internal note on the draft'])->assertCreated();
        Notification::assertCount(1);

        $this->as($viewer);
        $this->getJson("/api/v1/agreements/{$contract->id}/comments")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.can_delete', false);
        $this->postJson("/api/v1/agreements/{$contract->id}/comments", ['body' => 'Hi'])->assertForbidden();
        $this->deleteJson("/api/v1/agreement-comments/{$first}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->as($outsider);
        $this->getJson("/api/v1/agreements/{$contract->id}/comments")->assertForbidden();

        $this->as($site);
        $this->getJson("/api/v1/portal/agreements/{$contract->id}/comments")->assertNotFound();
        $this->as($stranger);
        $this->getJson("/api/v1/portal/agreements/{$contract->id}/comments")->assertNotFound();
        $this->as($buyer);
        $this->getJson("/api/v1/portal/agreements/{$draft->id}/comments")->assertNotFound();
        $this->postJson("/api/v1/portal/agreements/{$draft->id}/comments", ['body' => 'Hello'])->assertNotFound();
        $this->getJson("/api/v1/portal/agreements/{$contract->id}/comments")->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.author', 'Sam Sales')->assertJsonPath('data.0.can_delete', false);
        $this->postJson("/api/v1/portal/agreements/{$contract->id}/comments", ['body' => 'Monday works.'])->assertCreated()
            ->assertJsonPath('data.author', 'Hana Harbor')->assertJsonPath('data.from_customer', true);
        $alert = CrmNotification::where('user_id', $sales->id)->where('kind', 'agreement.comment')->sole();
        $this->assertStringContainsString('Hana Harbor commented on contract', $alert->title);
        $this->deleteJson("/api/v1/agreement-comments/{$first}", ['confirmation' => 'DELETE'])->assertForbidden();

        $this->as($sales);
        $this->deleteJson("/api/v1/agreement-comments/{$first}", ['confirmation' => 'delete'])->assertUnprocessable();
        $customerComment = $contract->comments()->where('from_customer', true)->value('id');
        $this->deleteJson("/api/v1/agreement-comments/{$customerComment}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->deleteJson("/api/v1/agreement-comments/{$first}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->as($admin);
        $this->getJson("/api/v1/agreements/{$contract->id}/comments")->assertJsonPath('data.0.can_delete', true);
        $this->deleteJson("/api/v1/agreement-comments/{$customerComment}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame(0, $contract->comments()->count());
    }

    public function test_a_lead_comments_on_a_proposal_by_its_link(): void
    {
        Notification::fake();
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $lead = Lead::factory()->create(['name' => 'Lena Lead', 'email' => 'lena@example.test']);
        $proposal = $this->agreement($sales, ['kind' => 'proposal', 'lead_id' => $lead->id]);
        $draft = $this->agreement($sales, ['kind' => 'proposal', 'lead_id' => $lead->id, 'status' => 'draft']);
        $base = "/api/v1/public/agreements/proposal/{$proposal->id}/{$proposal->public_hash}/comments";

        $this->guest();
        $this->getJson("/api/v1/public/agreements/proposal/{$proposal->id}/wronghashwronghash/comments")->assertNotFound();
        $this->getJson("/api/v1/public/agreements/contract/{$proposal->id}/{$proposal->public_hash}/comments")->assertNotFound();
        $this->getJson("/api/v1/public/agreements/proposal/{$draft->id}/{$draft->public_hash}/comments")->assertNotFound();
        $this->postJson("/api/v1/public/agreements/proposal/{$draft->id}/{$draft->public_hash}/comments", ['body' => 'Hi'])->assertNotFound();
        $this->getJson($base)->assertOk()->assertJsonCount(0, 'data');
        $this->postJson($base, ['body' => 'Is the price fixed?'])->assertCreated()->assertJsonPath('data.author', 'Lena Lead')->assertJsonPath('data.can_delete', false);
        $this->postJson($base, ['body' => 'Also, the color?', 'name' => 'Leo (husband)'])->assertCreated()->assertJsonPath('data.author', 'Leo (husband)');
        $this->assertSame(2, CrmNotification::where('user_id', $sales->id)->where('kind', 'agreement.comment')->count());
        $this->getJson($base)->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.body', 'Is the price fixed?');

        $this->as($sales);
        $this->postJson("/api/v1/agreements/{$proposal->id}/comments", ['body' => 'Fixed for 30 days.'])->assertCreated();
        Notification::assertSentTo(new AnonymousNotifiable, AgreementCommentMail::class,
            fn (AgreementCommentMail $mail, array $channels, AnonymousNotifiable $to): bool => array_key_exists('lena@example.test', (array) $to->routes['mail']));
    }
}
