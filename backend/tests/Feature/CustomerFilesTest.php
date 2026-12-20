<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CustomerFilesTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_upload_and_recovery_are_contact_scoped(): void
    {
        Storage::fake('local');
        [$owner, $peer, $outsider, $admin, $staff] = $this->users();

        $this->getJson('/api/v1/files')->assertUnauthorized();
        $this->login($owner);
        $this->postJson('/api/v1/files', [
            'file' => $this->text('permits.txt'),
            'customer_account_id' => $outsider->customer_account_id,
        ])->assertUnprocessable();
        $this->postJson('/api/v1/files', ['file' => UploadedFile::fake()->create('markup.html', 2, 'text/html')])
            ->assertUnprocessable();
        $id = $this->postJson('/api/v1/files', ['file' => $this->text('permits.txt')])
            ->assertCreated()->assertJsonPath('data.can_delete', true)
            ->assertJsonMissingPath('data.blob_id')->json('data.id');
        $file = CustomerFile::findOrFail($id);
        $path = '/api/v1/files/'.$id;
        Storage::disk('local')->assertExists($file->storagePath());
        $this->assertEquals($owner->customer_account_id, $file->customer_account_id);
        $this->get($path.'/download')->assertOk()->assertDownload('permits.txt')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->patchJson($path.'/sharing', ['customer_visible' => true])->assertForbidden();

        foreach ([$peer, $outsider, $staff] as $other) {
            $this->login($other);
            $expected = $other->isStaff() ? 403 : 404;
            $this->getJson($path.'/download')->assertStatus($expected);
            $this->deleteJson($path, ['confirmation' => 'DELETE'])->assertStatus($expected);
        }

        $this->login($owner);
        $this->deleteJson($path, ['confirmation' => ' DELETE '])->assertUnprocessable();
        $this->deleteJson($path, ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson($path.'/download')->assertNotFound();
        $this->getJson('/api/v1/files/trash')->assertOk()->assertJsonPath('data.0.id', $id);
        Storage::disk('local')->assertExists($file->storagePath());

        $this->login($peer);
        $this->getJson('/api/v1/files/trash')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/v1/files/trash/'.$id.'/restore')->assertNotFound();

        $this->login($owner);
        $this->postJson('/api/v1/files/trash/'.$id.'/restore')->assertNoContent();
        $this->get($path.'/download')->assertOk()->assertDownload('permits.txt');

        $this->login($admin);
        $this->deleteJson($path, ['confirmation' => 'DELETE'])->assertNoContent();
        $this->login($owner);
        $this->postJson('/api/v1/files/trash/'.$id.'/restore')->assertNotFound();
        $this->login($admin);
        $this->postJson('/api/v1/trash/customer-file/'.$id.'/restore')->assertNoContent();
        $this->get($path.'/download')->assertOk();
    }

    public function test_admin_can_share_with_an_account_and_revoke_access(): void
    {
        Storage::fake('local');
        [$owner, $peer, $outsider, $admin] = $this->users();
        $this->login($admin);
        $accountId = $owner->customer_account_id;
        $this->getJson('/api/v1/files/accounts')->assertOk()->assertJsonCount(2, 'data');
        $id = $this->postJson('/api/v1/files', [
            'file' => $this->text('schedule.txt'),
            'customer_account_id' => $accountId,
        ])->assertCreated()->assertJsonPath('data.customer_visible', false)->json('data.id');

        $path = '/api/v1/files/'.$id;
        $this->login($owner);
        $this->getJson('/api/v1/files')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($path.'/download')->assertNotFound();
        $this->getJson('/api/v1/files/accounts')->assertForbidden();

        $this->login($admin);
        $this->patchJson($path.'/sharing', ['customer_visible' => true])->assertNoContent();
        foreach ([$owner, $peer] as $contact) {
            $this->login($contact);
            $this->getJson('/api/v1/files')->assertOk()->assertJsonPath('data.0.id', $id)
                ->assertJsonPath('data.0.can_delete', false);
            $this->get($path.'/download')->assertOk();
            $this->deleteJson($path, ['confirmation' => 'DELETE'])->assertNotFound();
        }
        $this->login($outsider);
        $this->getJson('/api/v1/files?customer_account_id='.$accountId)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($path.'/download')->assertNotFound();

        $this->login($admin);
        $this->patchJson($path.'/sharing', ['customer_visible' => false])->assertNoContent();
        $this->login($owner);
        $this->getJson($path.'/download')->assertNotFound();
    }

    public function test_a_file_can_be_shared_with_one_contact_only(): void
    {
        Storage::fake('local');
        [$owner, $peer, $outsider, $admin] = $this->users();
        $this->login($admin);
        $id = $this->postJson('/api/v1/files', ['file' => $this->text('offer.txt'), 'customer_account_id' => $owner->customer_account_id])->assertCreated()
            ->assertJsonPath('data.shared_with', [])->assertJsonCount(2, 'data.contacts')->json('data.id');
        $path = '/api/v1/files/'.$id;
        // Only this customer's contacts can be picked.
        $this->patchJson($path.'/sharing', ['customer_visible' => false, 'contact_ids' => [$owner->id, $outsider->id]])->assertUnprocessable()->assertJsonValidationErrors('contact_ids');
        $this->patchJson($path.'/sharing', ['customer_visible' => false, 'contact_ids' => [$admin->id]])->assertUnprocessable();
        $this->patchJson($path.'/sharing', ['customer_visible' => false, 'contact_ids' => [$owner->id]])->assertNoContent();
        $this->getJson('/api/v1/files')->assertJsonPath('data.0.shared_with', [$owner->id]);

        $this->login($owner);
        $this->getJson('/api/v1/files')->assertJsonPath('data.0.id', $id)->assertJsonMissingPath('data.0.contacts')->assertJsonMissingPath('data.0.shared_with');
        $this->get($path.'/download')->assertOk();
        foreach ([$peer, $outsider] as $other) {
            $this->login($other);
            $this->getJson('/api/v1/files')->assertJsonCount(0, 'data');
            $this->getJson($path.'/download')->assertNotFound();
        }

        // A contact who moved to another customer loses it, and turning sharing off clears the picks.
        $owner->forceFill(['customer_account_id' => $outsider->customer_account_id])->save();
        $this->login($owner);
        $this->getJson($path.'/download')->assertNotFound();
        $this->login($admin);
        $this->patchJson($path.'/sharing', ['customer_visible' => false])->assertNoContent();
        $this->assertDatabaseCount('customer_file_contacts', 0);
    }

    public function test_staff_keep_a_dropbox_or_drive_link_among_the_files(): void
    {
        Storage::fake('local');
        [$owner, , , $admin] = $this->users();
        $link = ['customer_account_id' => $owner->customer_account_id, 'name' => 'Kitchen plan', 'customer_visible' => true];
        $this->login($admin);
        foreach (['http://www.dropbox.com/s/a', 'https://dropbox.com.evil.example/a', 'https://x@www.dropbox.com/a', 'javascript:alert(1)', 'https://example.test/a'] as $url) {
            $this->postJson('/api/v1/files/links', $link + ['link_url' => $url])->assertUnprocessable()->assertJsonValidationErrors('link_url');
        }
        $id = $this->postJson('/api/v1/files/links', $link + ['link_url' => 'https://www.dropbox.com/scl/fi/abc/plan.html?rlkey=1'])->assertCreated()->json('data.id');
        $this->login($owner);
        $this->postJson('/api/v1/files/links', $link + ['link_url' => 'https://drive.google.com/file/d/1'])->assertForbidden();
        $this->getJson('/api/v1/files')->assertJsonPath('data.0.link_url', 'https://www.dropbox.com/scl/fi/abc/plan.html?rlkey=1');
        $this->getJson("/api/v1/files/{$id}/download")->assertNotFound();
    }

    private function text(string $name): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, 'Ordinary fixture document.');
    }

    private function users(): array
    {
        $account = CustomerAccount::factory()->create();
        $otherAccount = CustomerAccount::factory()->create();

        return [
            User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]),
            User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]),
            User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $otherAccount->id]),
            User::factory()->create(['role' => UserRole::Admin]),
            User::factory()->create(['role' => UserRole::Staff]),
        ];
    }

    private function login(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('files-test')->plainTextToken);
    }
}
