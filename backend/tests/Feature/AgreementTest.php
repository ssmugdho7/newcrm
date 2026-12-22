<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;
use App\Notifications\AgreementMail;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class AgreementTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function signature(): string
    {
        $image = imagecreatetruecolor(300, 100);
        imagefill($image, 0, 0, imagecolorallocate($image, 255, 255, 255));
        imageline($image, 10, 80, 290, 20, imagecolorallocate($image, 0, 0, 0));
        ob_start();
        imagepng($image);

        return 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
    }

    private function sales(): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
    }

    public function test_staff_write_a_contract_send_it_and_the_customer_signs_it_by_link(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $owner = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => PortalPermissions::keys()]);
        User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::PROJECTS]]);
        $staff = $this->sales();
        $this->as($staff);

        $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'Roof work', 'content' => "Scope\r\nTerms"])->assertUnprocessable()->assertJsonValidationErrors('customer_account_id');
        $id = $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'Roof work', 'content' => "Scope\r\nTerms", 'customer_account_id' => $account->id, 'value_cents' => 1250000, 'starts_on' => '2027-01-01', 'ends_on' => '2027-06-30'])
            ->assertCreated()->assertJsonPath('data.content', "Scope\nTerms")->json('data.id');
        // The number is the id, padded. MySQL keeps counting ids across rolled-back tests, so compare with this record's id.
        $this->getJson("/api/v1/agreements/{$id}")->assertJsonPath('data.number', 'CON-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT));

        $record = Agreement::findOrFail($id);
        $this->getJson("/api/v1/public/agreements/contract/{$id}/{$record->public_hash}")->assertNotFound();

        $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 1, 'action' => 'send', 'notify' => true])->assertOk()->assertJsonPath('data.status', 'sent')
            ->assertJsonPath('data.public_path', "/contract/{$id}/{$record->public_hash}");
        Notification::assertSentTo($owner, AgreementMail::class);
        Notification::assertCount(1);

        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $this->getJson("/api/v1/public/agreements/contract/{$id}/wronghashwronghash")->assertNotFound();
        $this->getJson("/api/v1/public/agreements/proposal/{$id}/{$record->public_hash}")->assertNotFound();
        $this->getJson("/api/v1/public/agreements/contract/{$id}/{$record->public_hash}")->assertOk()
            ->assertJsonPath('data.can_answer', true)->assertJsonMissingPath('data.revision')->assertJsonMissingPath('data.public_path');

        $url = "/api/v1/public/agreements/contract/{$id}/{$record->public_hash}/answer";
        $this->postJson($url, ['decision' => 'accept', 'name' => 'Hana Harbor', 'signature' => 'data:image/png;base64,AAAA', 'agree' => true])->assertUnprocessable()->assertJsonValidationErrors('signature');
        $this->postJson($url, ['decision' => 'accept', 'name' => 'Hana Harbor', 'signature' => $this->signature()])->assertUnprocessable()->assertJsonValidationErrors('agree');
        $this->postJson($url, ['decision' => 'accept', 'name' => 'Hana Harbor', 'email' => 'hana@example.test', 'signature' => $this->signature(), 'agree' => true])->assertOk()
            ->assertJsonPath('data.status', 'accepted')->assertJsonPath('data.signer_name', 'Hana Harbor');
        $this->postJson($url, ['decision' => 'decline'])->assertConflict();

        $this->assertSame(1, CrmNotification::where('user_id', $staff->id)->where('kind', 'agreement')->count());
        $this->as($staff);
        $this->getJson("/api/v1/agreements/{$id}")->assertJsonPath('data.signer_email', 'hana@example.test')->assertJsonPath('data.signature', fn ($s) => str_starts_with($s, 'data:image/png'));
        $this->deleteJson("/api/v1/agreements/{$id}", ['revision' => 3, 'confirmation' => 'DELETE'])->assertConflict();
        $this->patchJson("/api/v1/agreements/{$id}", ['revision' => 3, 'title' => 'Changed', 'content' => 'x', 'customer_account_id' => $account->id])->assertConflict();
    }

    public function test_portal_contacts_see_only_their_kinds_and_can_answer_proposals(): void
    {
        $account = CustomerAccount::factory()->create();
        $other = CustomerAccount::factory()->create();
        $staff = $this->sales();
        $make = function (array $values) use ($staff, $account): Agreement {
            $agreement = new Agreement;
            $agreement->forceFill($values + ['created_by' => $staff->id, 'title' => 'T', 'content' => 'C', 'status' => 'sent', 'customer_account_id' => $account->id])->save();

            return $agreement;
        };
        $contract = $make(['kind' => 'contract']);
        $proposal = $make(['kind' => 'proposal', 'valid_until' => now()->addWeek()->toDateString()]);
        $expired = $make(['kind' => 'proposal', 'valid_until' => BusinessDay::today()->subDay()->toDateString()]);
        $draft = $make(['kind' => 'proposal', 'status' => 'draft']);
        $foreign = $make(['kind' => 'proposal', 'customer_account_id' => $other->id]);

        $buyer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::PROPOSALS]]);
        $site = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::PROJECTS]]);

        $this->as($site);
        $this->getJson('/api/v1/portal/agreements')->assertForbidden();

        $this->as($buyer);
        $ids = collect($this->getJson('/api/v1/portal/agreements')->assertOk()->json('data'))->pluck('id')->sort()->values()->all();
        $this->assertSame([$proposal->id, $expired->id], $ids);
        $this->getJson("/api/v1/portal/agreements/{$contract->id}")->assertNotFound();
        $this->getJson("/api/v1/portal/agreements/{$draft->id}")->assertNotFound();
        $this->getJson("/api/v1/portal/agreements/{$foreign->id}")->assertNotFound();
        $this->getJson("/api/v1/portal/agreements/{$expired->id}")->assertJsonPath('data.expired', true)->assertJsonPath('data.can_answer', false);
        $this->postJson("/api/v1/portal/agreements/{$expired->id}/answer", ['decision' => 'decline'])->assertConflict();
        $this->postJson("/api/v1/portal/agreements/{$proposal->id}/answer", ['decision' => 'decline'])->assertOk()->assertJsonPath('data.status', 'declined');
        $this->assertSame($buyer->email, $proposal->fresh()->signer_email);
    }

    public function test_proposals_can_go_to_leads_and_only_sales_staff_manage_them(): void
    {
        Notification::fake();
        $lead = Lead::factory()->create(['email' => 'lena@example.test']);
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::LEADS_DELETE]]));
        $this->getJson('/api/v1/agreements')->assertForbidden();

        $this->as($this->sales());
        $id = $this->postJson('/api/v1/agreements', ['kind' => 'proposal', 'title' => 'Deck', 'content' => 'Offer', 'lead_id' => $lead->id, 'valid_until' => '2030-01-01', 'starts_on' => '2027-01-01'])
            ->assertCreated()->assertJsonPath('data.lead.id', $lead->id)->assertJsonPath('data.starts_on', null)->json('data.id');
        $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk();
        $this->postJson("/api/v1/agreements/{$id}/send")->assertOk()->assertJsonPath('data.sent', 1);
        Notification::assertSentTo(new AnonymousNotifiable, AgreementMail::class, fn ($n, $c, $notifiable) => array_key_exists('lena@example.test', $notifiable->routes['mail']));

        $this->getJson('/api/v1/agreements?kind=proposal&q=Deck')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 2, 'action' => 'void'])->assertOk()->assertJsonPath('data.status', 'void');
        $this->deleteJson("/api/v1/agreements/{$id}", ['revision' => 3])->assertUnprocessable();
        $this->deleteJson("/api/v1/agreements/{$id}", ['revision' => 3, 'confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSoftDeleted('agreements', ['id' => $id]);
    }
}
