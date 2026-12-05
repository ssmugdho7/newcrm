<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProjectFilesTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_project_members_see_and_attach_the_customers_files_without_the_files_grant(): void
    {
        Storage::fake('local');
        $account = CustomerAccount::factory()->create();
        $other = CustomerAccount::factory()->create();
        $project = Project::factory()->create(['customer_account_id' => $account->id, 'client_visible' => true]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $project->members()->attach($member);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $foreign = CustomerFile::create(['customer_account_id' => $other->id, 'uploaded_by' => $outsider->id, 'name' => 'other.pdf', 'blob_id' => (string) str()->uuid(), 'size' => 3]);
        $existing = CustomerFile::create(['customer_account_id' => $account->id, 'uploaded_by' => $customer->id, 'name' => 'survey.pdf', 'blob_id' => (string) str()->uuid(), 'size' => 3, 'customer_upload' => true]);
        Storage::disk('local')->put($existing->storagePath(), 'pdf');

        $this->as($member);
        $id = $this->post("/api/v1/projects/{$project->id}/files", ['file' => UploadedFile::fake()->create('Kitchen plan.docx', 6000), 'customer_visible' => 1], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');
        $this->post("/api/v1/projects/{$project->id}/files", ['file' => UploadedFile::fake()->create('IMG_0042.heic', 3000, 'image/heic')], ['Accept' => 'application/json'])->assertCreated();
        $this->post("/api/v1/projects/{$project->id}/files", ['file' => UploadedFile::fake()->create('huge.pdf', 11000)], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->post("/api/v1/projects/{$project->id}/files", ['file' => UploadedFile::fake()->create('run.exe', 5)], ['Accept' => 'application/json'])->assertUnprocessable();

        $this->getJson("/api/v1/projects/{$project->id}/files")->assertOk()->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.this_project', true)->assertJsonPath('data.2.name', 'survey.pdf');
        $this->get("/api/v1/projects/{$project->id}/files/{$existing->id}")->assertOk();
        $this->getJson("/api/v1/projects/{$project->id}/files/{$foreign->id}")->assertNotFound();
        $this->getJson('/api/v1/files')->assertForbidden();

        $this->as($outsider);
        $this->getJson("/api/v1/projects/{$project->id}/files")->assertNotFound();
        $this->getJson("/api/v1/projects/{$project->id}/files/{$existing->id}")->assertNotFound();

        // Shared project attachments show up in the customer's Files.
        $this->as($customer);
        $this->getJson('/api/v1/files')->assertOk()->assertJsonFragment(['name' => 'Kitchen plan.docx'])->assertJsonMissing(['name' => 'IMG_0042.heic']);
        $this->getJson("/api/v1/projects/{$project->id}/files")->assertNotFound();
        $this->assertSame($project->id, CustomerFile::find($id)->project_id);
    }
}
