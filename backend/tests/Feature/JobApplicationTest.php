<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\JobApplication;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class JobApplicationTest extends TestCase
{
    use RefreshDatabase;

    private function application(array $changes = []): array
    {
        return array_replace([
            'first_name' => 'Sam', 'last_name' => 'Rivera', 'email' => 'SAM@example.test', 'phone' => '813-555-0101',
            'position' => 'Roofer', 'experience' => '3 years', 'employment_type' => 'Full time', 'skills' => 'shingles, metal roofs',
            'answers' => array_fill_keys(array_keys(JobApplication::QUESTIONS), 'yes'), 'signed_name' => 'Sam Rivera', 'agree' => '1',
        ], $changes);
    }

    public function test_anyone_can_apply_and_only_team_managers_read_applications(): void
    {
        Storage::fake('local');
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $hr = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::HR_MANAGE]]);
        $crew = User::factory()->create(['role' => UserRole::Staff]);

        $this->getJson('/api/v1/public/job-application')->assertOk()->assertJsonPath('data.positions.2', 'Roofer');
        $this->postJson('/api/v1/public/job-application', $this->application(['position' => 'Astronaut', 'answers' => ['heights' => 'yes'], 'agree' => '0']))
            ->assertUnprocessable()->assertJsonValidationErrors(['position', 'answers.lift_50', 'agree']);
        $this->post('/api/v1/public/job-application', $this->application([
            'resume' => UploadedFile::fake()->create('resume.pdf', 20, 'application/pdf'),
            'license' => UploadedFile::fake()->create('page.html', 2, 'text/html'),
        ]), ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('license');
        $this->post('/api/v1/public/job-application', $this->application(['resume' => UploadedFile::fake()->create('resume.pdf', 20, 'application/pdf')]), ['Accept' => 'application/json'])->assertCreated();
        // A bot filling the hidden field is told it worked, and nothing is kept.
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.7'])->postJson('/api/v1/public/job-application', $this->application(['company_fax' => 'x']))->assertCreated();
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1']);

        $application = JobApplication::sole();
        $this->assertSame(['sam@example.test', ['shingles', 'metal roofs'], 'new'], [$application->email, $application->skills, $application->status]);
        $this->assertSame(2, CrmNotification::query()->where('kind', 'job.application')->count());
        $file = $application->files()->sole();
        Storage::disk('local')->assertExists($file->storagePath());

        Sanctum::actingAs($crew);
        $this->getJson('/api/v1/job-applications')->assertForbidden();
        $this->getJson("/api/v1/job-applications/{$application->id}/files/{$file->id}")->assertForbidden();

        Sanctum::actingAs($hr);
        $this->getJson('/api/v1/job-applications?status=new&q=rivera')->assertOk()->assertJsonPath('data.0.name', 'Sam Rivera')->assertJsonPath('meta.counts.new', 1);
        $this->getJson("/api/v1/job-applications/{$application->id}")->assertOk()->assertJsonPath('data.answers.0.answer', 'yes')->assertJsonMissingPath('data.files.0.blob_id');
        $this->get("/api/v1/job-applications/{$application->id}/files/{$file->id}")->assertOk()->assertDownload('resume.pdf');
        $this->patchJson("/api/v1/job-applications/{$application->id}", ['status' => 'interview', 'rating' => 4, 'staff_notes' => ' Call Monday '])
            ->assertOk()->assertJsonPath('data.status', 'interview')->assertJsonPath('data.staff_notes', 'Call Monday')->assertJsonPath('data.reviewed_by', $hr->name);
        $this->patchJson("/api/v1/job-applications/{$application->id}", ['rating' => 9])->assertUnprocessable();

        Sanctum::actingAs($admin);
        $this->deleteJson("/api/v1/job-applications/{$application->id}")->assertUnprocessable();
        $this->deleteJson("/api/v1/job-applications/{$application->id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseCount('job_application_files', 0);
        Storage::disk('local')->assertMissing($file->storagePath());
    }
}
