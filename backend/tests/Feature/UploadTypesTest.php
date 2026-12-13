<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class UploadTypesTest extends TestCase
{
    use RefreshDatabase;

    public function test_administrators_choose_the_file_types_and_uploads_follow_them(): void
    {
        Storage::fake('local');
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->getJson('/api/v1/settings/upload-types')->assertUnauthorized();
        $this->login($customer);
        $this->getJson('/api/v1/settings/upload-types')->assertOk()
            ->assertJsonPath('data.types.0', 'pdf')->assertJsonPath('data.max_kb', 10240)->assertJsonMissingPath('data.catalogue');
        $this->putJson('/api/v1/settings/upload-types', ['types' => ['pdf']])->assertForbidden();
        $this->login($staff);
        $this->putJson('/api/v1/settings/upload-types', ['types' => ['pdf']])->assertForbidden();

        // Types a browser could run are never offered.
        $this->login($admin);
        $this->getJson('/api/v1/settings/upload-types')->assertOk()->assertJsonPath('data.catalogue.0.group', 'Documents');
        foreach (['html', 'svg', 'php', 'exe', 'js'] as $unsafe) {
            $this->putJson('/api/v1/settings/upload-types', ['types' => ['pdf', $unsafe]])->assertUnprocessable()->assertJsonValidationErrors('types.1');
        }
        $this->putJson('/api/v1/settings/upload-types', ['types' => []])->assertUnprocessable()->assertJsonValidationErrors('types');
        $this->putJson('/api/v1/settings/upload-types', ['types' => ['zip', 'pdf']])->assertOk()->assertJsonPath('data.types', ['pdf', 'zip']);
        $this->assertDatabaseHas('crm_settings', ['key' => 'upload_types', 'updated_by' => $admin->id]);

        // Enforced on upload: text is no longer allowed, a zip now is.
        $this->login($customer);
        $this->getJson('/api/v1/settings/upload-types')->assertJsonPath('data.types', ['pdf', 'zip']);
        $this->postJson('/api/v1/files', ['file' => UploadedFile::fake()->createWithContent('notes.txt', 'Plain notes')])
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->postJson('/api/v1/files', ['file' => UploadedFile::fake()->createWithContent('plans.zip', $this->zip())])->assertCreated();
        $this->postJson('/api/v1/files', ['file' => UploadedFile::fake()->createWithContent('page.html', '<p>x</p>')])
            ->assertUnprocessable()->assertJsonValidationErrors('file');

        // Ticket attachments follow the same list.
        $this->post('/api/v1/support/tickets', ['subject' => 'Leak', 'message' => 'Water in the attic.', 'attachments' => [UploadedFile::fake()->createWithContent('notes.txt', 'x')]], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('attachments.0');
    }

    private function zip(): string
    {
        $path = tempnam(sys_get_temp_dir(), 'zip');
        $zip = new \ZipArchive;
        $zip->open($path, \ZipArchive::OVERWRITE);
        $zip->addFromString('plan.txt', 'Roof plan');
        $zip->close();
        $bytes = (string) file_get_contents($path);
        unlink($path);

        return $bytes;
    }

    private function login(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('upload-types-test')->plainTextToken);
    }
}
