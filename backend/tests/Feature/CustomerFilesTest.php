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
