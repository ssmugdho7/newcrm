<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\User;
use App\Models\Vendor;
use App\Notifications\VendorContractMail;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class VendorContractsTest extends TestCase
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

    private function vendor(): Vendor
    {
        $vendor = new Vendor;
        $vendor->forceFill(['type' => 'subcontractor', 'name' => 'Ace Roofing', 'contact_name' => 'Al Ace', 'email' => 'al@ace.test', 'trade' => 'Roofing', 'active' => true, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id])->save();

        return $vendor;
    }

    public function test_a_subcontract_is_written_from_a_template_sent_signed_by_the_subcontractor_and_countersigned(): void
    {
        Notification::fake();
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $vendor = $this->vendor();
        $project = Project::factory()->create(['name' => 'Harbor Roof']);

        $this->as($buyer);
        $template = $this->postJson('/api/v1/vendor-contract-templates', ['name' => 'Roofing', 'body' => '{vendor_name} ({vendor_contact}) will roof {project_name} for {contract_value}, starting {start_date}.'])
            ->assertCreated()->json('data.id');
        $this->postJson('/api/v1/vendor-contracts', ['vendor_id' => $vendor->id, 'title' => 'Roof labor'])->assertJsonValidationErrors('body');
        $created = $this->postJson('/api/v1/vendor-contracts', ['vendor_id' => $vendor->id, 'project_id' => $project->id, 'template_id' => $template,
            'title' => 'Roof labor', 'value' => '12500.50', 'starts_on' => '2027-02-01', 'ends_on' => '2027-01-01'])->assertJsonValidationErrors('ends_on');
        $created = $this->postJson('/api/v1/vendor-contracts', ['vendor_id' => $vendor->id, 'project_id' => $project->id, 'template_id' => $template,
            'title' => 'Roof labor', 'value' => '12500.50', 'starts_on' => '2027-02-01'])->assertCreated()
            ->assertJsonPath('data.body', 'Ace Roofing (Al Ace) will roof Harbor Roof for $12,500.50, starting February 1, 2027.')
            ->assertJsonPath('data.status', 'draft')->assertJsonPath('data.public_path', null);
        $id = $created->json('data.id');
        $this->patchJson("/api/v1/vendor-contracts/{$id}", ['revision' => 1, 'title' => 'Roof labor, phase 1', 'body' => 'Tear off and replace.', 'value' => 12500.5])
            ->assertOk()->assertJsonPath('data.revision', 2);
        $this->patchJson("/api/v1/vendor-contracts/{$id}", ['revision' => 1, 'title' => 'x', 'body' => 'y'])->assertStatus(409);

        $sent = $this->postJson("/api/v1/vendor-contracts/{$id}/transition", ['action' => 'send', 'revision' => 2, 'email' => true])->assertOk()
            ->assertJsonPath('data.status', 'sent')->assertJsonPath('emailed', true);
        Notification::assertSentOnDemand(VendorContractMail::class);
        $path = $sent->json('data.public_path');
        $this->assertMatchesRegularExpression('#^/subcontract/'.$id.'/[A-Za-z0-9]{40}$#', $path);
        $hash = basename($path);
        $this->patchJson("/api/v1/vendor-contracts/{$id}", ['revision' => 3, 'title' => 'x', 'body' => 'y'])->assertStatus(409);

        // The subcontractor, signed out.
        $this->app['auth']->forgetGuards();
        $this->withHeaders(['Authorization' => '']);
        $this->getJson("/api/v1/public/vendor-contracts/{$id}/".str_repeat('a', 40))->assertNotFound();
        $this->getJson("/api/v1/public/vendor-contracts/{$id}/{$hash}")->assertOk()->assertJsonPath('data.can_answer', true)
            ->assertJsonPath('data.body', 'Tear off and replace.')->assertJsonMissingPath('data.created_by');
        $this->postJson("/api/v1/public/vendor-contracts/{$id}/{$hash}/answer", ['decision' => 'accept', 'name' => 'Al Ace', 'signature' => 'data:image/png;base64,AAAA', 'agree' => true])
            ->assertJsonValidationErrors('signature');
        $this->postJson("/api/v1/public/vendor-contracts/{$id}/{$hash}/answer", ['decision' => 'accept', 'name' => 'Al Ace', 'signature' => $this->signature(), 'agree' => true])
            ->assertOk()->assertJsonPath('data.status', 'signed')->assertJsonPath('data.can_answer', false);
        $this->postJson("/api/v1/public/vendor-contracts/{$id}/{$hash}/answer", ['decision' => 'decline'])->assertStatus(409);
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $buyer->id, 'kind' => 'vendor_contract', 'url' => "/admin/vendor-contracts/{$id}"]);

        $this->as($buyer);
        $revision = $this->getJson("/api/v1/vendor-contracts/{$id}")->assertJsonPath('data.vendor_signer_name', 'Al Ace')->json('data.revision');
        $this->postJson("/api/v1/vendor-contracts/{$id}/countersign", ['revision' => $revision, 'name' => 'Harold C', 'signature' => $this->signature()])
            ->assertOk()->assertJsonPath('data.company_signer_name', 'Harold C');
        $this->postJson("/api/v1/vendor-contracts/{$id}/countersign", ['revision' => $revision + 1, 'name' => 'Again', 'signature' => $this->signature()])->assertStatus(409);
        $this->deleteJson("/api/v1/vendor-contracts/{$id}", ['revision' => $revision + 1, 'confirmation' => 'DELETE'])->assertStatus(409);
        $this->getJson("/api/v1/vendor-contracts?vendor_id={$vendor->id}")->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_withdrawing_kills_the_link_and_only_purchasing_staff_get_in(): void
    {
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $vendor = $this->vendor();

        $this->as($buyer);
        $id = $this->postJson('/api/v1/vendor-contracts', ['vendor_id' => $vendor->id, 'title' => 'Gutters', 'body' => 'Install gutters.'])->assertCreated()->json('data.id');
        $hash = basename($this->postJson("/api/v1/vendor-contracts/{$id}/transition", ['action' => 'send', 'revision' => 1])->assertJsonPath('emailed', false)->json('data.public_path'));
        $this->postJson("/api/v1/vendor-contracts/{$id}/transition", ['action' => 'withdraw', 'revision' => 2])->assertOk()->assertJsonPath('data.status', 'draft');
        $this->getJson("/api/v1/public/vendor-contracts/{$id}/{$hash}")->assertNotFound();

        $this->as($viewer);
        $this->getJson("/api/v1/vendor-contracts/{$id}")->assertOk();
        $this->getJson('/api/v1/vendor-contract-templates')->assertOk();
        $this->postJson("/api/v1/vendor-contracts/{$id}/transition", ['action' => 'send', 'revision' => 3])->assertForbidden();
        $this->as($sales);
        $this->getJson('/api/v1/vendor-contracts')->assertForbidden();

        $this->as($buyer);
        $this->deleteJson("/api/v1/vendor-contracts/{$id}", ['revision' => 3])->assertJsonValidationErrors('confirmation');
        $this->deleteJson("/api/v1/vendor-contracts/{$id}", ['revision' => 3, 'confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseCount('vendor_contracts', 0);
    }
}
