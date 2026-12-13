<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\MediaFile;
use App\Models\MediaFolder;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MediaLibraryTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function signedOut(): void
    {
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
    }

    private function folder(string $name, ?string $visibility, ?int $parent = null): int
    {
        return $this->postJson('/api/v1/media/folders', ['name' => $name, 'visibility' => $visibility, 'parent_id' => $parent])->assertCreated()->json('data.id');
    }

    private function upload(?int $folder, string $name = 'logo.png'): int
    {
        $file = str_ends_with($name, '.png') ? UploadedFile::fake()->image($name, 40, 20) : UploadedFile::fake()->create($name, 12, 'application/pdf');

        return $this->post('/api/v1/media/files', ['file' => $file, 'folder_id' => $folder], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
    }

    public function test_team_folders_are_shared_private_folders_are_not_and_customers_have_no_access(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        $colleague = User::factory()->create(['role' => UserRole::Staff]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        $this->as($customer);
        $this->getJson('/api/v1/media')->assertForbidden();
        $this->postJson('/api/v1/media/folders', ['name' => 'Mine', 'visibility' => 'team'])->assertForbidden();

        $this->as($owner);
        $this->postJson('/api/v1/media/folders', ['name' => 'Brand'])->assertUnprocessable()->assertJsonValidationErrors('visibility');
        $team = $this->folder('Brand', 'team');
        $this->postJson('/api/v1/media/folders', ['name' => 'brand', 'visibility' => 'team'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $private = $this->folder('Payroll scans', 'private');
        $sub = $this->folder('Logos', null, $team);
        $teamFile = $this->upload($sub, 'mark.png');
        $privateFile = $this->upload($private, 'w2.pdf');
        $mine = $this->upload(null, 'notes.pdf');
        $this->getJson('/api/v1/media')->assertOk()
            ->assertJsonPath('data.folders.*.name', ['Brand', 'Payroll scans'])
            ->assertJsonPath('data.files.*.id', [$mine]);
        $this->getJson("/api/v1/media?folder={$sub}")->assertOk()
            ->assertJsonPath('data.trail.*.name', ['Brand', 'Logos'])
            ->assertJsonPath('data.folder.visibility', 'team')
            ->assertJsonPath('data.files.0.name', 'mark.png')
            ->assertJsonPath('data.files.0.public_path', null);

        $this->as($colleague);
        $this->getJson('/api/v1/media')->assertOk()->assertJsonPath('data.folders.*.name', ['Brand'])->assertJsonPath('data.files', []);
        $this->getJson("/api/v1/media?folder={$private}")->assertNotFound();
        $this->get("/api/v1/media/files/{$privateFile}/download")->assertNotFound();
        $this->get("/api/v1/media/files/{$mine}/download")->assertNotFound();
        $this->get("/api/v1/media/files/{$teamFile}/download")->assertOk()->assertHeader('Content-Type', 'application/octet-stream');
        // Colleagues add to shared folders but can't rename or delete others' files or folders.
        $this->upload($sub, 'other.png');
        $this->patchJson("/api/v1/media/files/{$teamFile}", ['name' => 'Mine now'])->assertForbidden();
        $this->deleteJson("/api/v1/media/files/{$teamFile}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->patchJson("/api/v1/media/folders/{$team}", ['visibility' => 'public'])->assertForbidden();
        $this->getJson('/api/v1/media?q=w2')->assertOk()->assertJsonPath('data.files', []);
        $this->getJson('/api/v1/media?q=mark')->assertOk()->assertJsonPath('data.files.0.id', $teamFile)->assertJsonPath('data.files.0.folder.*.name', ['Brand', 'Logos']);

        $this->as($admin);
        $this->getJson("/api/v1/media?folder={$private}")->assertOk()->assertJsonPath('data.files.0.name', 'w2.pdf');
        $this->getJson('/api/v1/media')->assertOk()->assertJsonPath('data.files', []);
    }

    public function test_public_folders_give_files_a_link_that_stops_working_when_the_folder_is_closed(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        $this->as($owner);
        $folder = $this->folder('Website', 'public');
        $sub = $this->folder('Gallery', null, $folder);
        $image = $this->upload($sub, 'roof.png');
        $pdf = $this->upload($folder, 'brochure.pdf');
        $path = $this->getJson("/api/v1/media?folder={$sub}")->json('data.files.0.public_path');
        $this->assertMatchesRegularExpression('#^/media/[A-Za-z0-9]{40}/roof\.png$#', $path);
        $key = explode('/', $path)[2];
        // Images preview inline for staff too.
        $this->get("/api/v1/media/files/{$image}/download?inline=1")->assertOk()->assertHeader('Content-Type', 'image/png');

        $this->signedOut();
        $response = $this->get("/api/v1/public/media/{$key}")->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('sandbox', $response->headers->get('Content-Security-Policy'));
        $this->assertStringStartsWith('inline', $response->headers->get('Content-Disposition'));
        $pdfKey = MediaFile::query()->findOrFail($pdf)->public_key;
        $this->get("/api/v1/public/media/{$pdfKey}")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->get('/api/v1/public/media/'.str_repeat('a', 40))->assertNotFound();

        $this->as($owner);
        $this->patchJson("/api/v1/media/folders/{$sub}", ['visibility' => 'private'])->assertUnprocessable()->assertJsonValidationErrors('visibility');
        $this->patchJson("/api/v1/media/folders/{$folder}", ['visibility' => 'team'])->assertOk()->assertJsonPath('data.visibility', 'team');
        $this->signedOut();
        $this->get("/api/v1/public/media/{$key}")->assertNotFound();

        $this->as($owner);
        $this->patchJson("/api/v1/media/folders/{$folder}", ['visibility' => 'public'])->assertOk();
        $this->deleteJson("/api/v1/media/files/{$image}", ['confirmation' => 'delete'])->assertUnprocessable();
        $this->deleteJson("/api/v1/media/files/{$image}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSoftDeleted('media_files', ['id' => $image, 'deleted_by' => $owner->id]);
        $this->signedOut();
        $this->get("/api/v1/public/media/{$key}")->assertNotFound();
    }

    public function test_files_are_renamed_keeping_their_type_and_moved_between_folders(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        $uploader = User::factory()->create(['role' => UserRole::Staff]);
        $this->as($owner);
        $shared = $this->folder('Shared', 'team');
        $private = $this->folder('Owner only', 'private');

        $this->as($uploader);
        $file = $this->upload($shared, 'IMG_0001.png');
        $this->patchJson("/api/v1/media/files/{$file}", ['name' => 'Front elevation'])->assertOk()->assertJsonPath('data.name', 'Front elevation.png');
        $this->patchJson("/api/v1/media/files/{$file}", ['name' => 'a/b\\c.png'])->assertOk()->assertJsonPath('data.name', 'a-b-c.png');
        $this->patchJson("/api/v1/media/files/{$file}", ['folder_id' => $private])->assertUnprocessable()->assertJsonValidationErrors('folder_id');

        // The top folder's owner tidies anyone's files in it.
        $this->as($owner);
        $this->patchJson("/api/v1/media/files/{$file}", ['folder_id' => $private])->assertOk()->assertJsonPath('data.folder_id', $private);
        $this->as($uploader);
        $this->get("/api/v1/media/files/{$file}/download")->assertNotFound();

        // Moving to "My files" makes it the mover's own.
        $this->as($owner);
        $this->patchJson("/api/v1/media/files/{$file}", ['folder_id' => null])->assertOk()->assertJsonPath('data.folder_id', null);
        $this->assertSame($owner->id, MediaFile::query()->findOrFail($file)->uploaded_by);
        $this->getJson('/api/v1/media')->assertJsonPath('data.files.0.id', $file);
    }

    public function test_only_empty_folders_are_deleted_and_uploads_follow_the_allowed_types(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        $this->as($owner);
        $top = $this->folder('Projects', 'team');
        $child = $this->folder('2026', null, $top);
        $file = $this->upload($child, 'plan.pdf');

        $this->post('/api/v1/media/files', ['file' => UploadedFile::fake()->create('page.html', 1, 'text/html'), 'folder_id' => $top], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->post('/api/v1/media/files', ['file' => UploadedFile::fake()->create('big.pdf', 10241, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('file');

        $this->deleteJson("/api/v1/media/folders/{$top}", ['confirmation' => 'DELETE'])->assertStatus(409);
        $this->deleteJson("/api/v1/media/folders/{$child}", ['confirmation' => 'DELETE'])->assertStatus(409);
        $this->as(User::factory()->create(['role' => UserRole::Staff]));
        $this->deleteJson("/api/v1/media/folders/{$child}", ['confirmation' => 'DELETE'])->assertForbidden();

        $this->as($owner);
        $this->deleteJson("/api/v1/media/files/{$file}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->deleteJson("/api/v1/media/folders/{$child}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->deleteJson("/api/v1/media/folders/{$top}", ['confirmation' => 'DELETE'])->assertNoContent();
        // A file in Trash keeps its uploader and lands in their own files if restored.
        $this->assertNull(MediaFile::onlyTrashed()->findOrFail($file)->folder_id);

        $parent = null;
        for ($level = 1; $level <= MediaFolder::MAX_DEPTH; $level++) {
            $parent = $this->folder("Level {$level}", $parent ? null : 'team', $parent);
        }
        $this->postJson('/api/v1/media/folders', ['name' => 'Too deep', 'parent_id' => $parent])->assertUnprocessable()->assertJsonValidationErrors('name');

        $this->as(User::factory()->create(['role' => UserRole::Admin]));
        $this->getJson('/api/v1/trash?type=media-file')->assertOk()->assertJsonPath('data.0.title', 'plan.pdf');
        $this->postJson("/api/v1/trash/media-file/{$file}/restore")->assertNoContent();
        $this->assertSame($owner->id, MediaFile::query()->findOrFail($file)->uploaded_by);
    }
}
