<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProjectFieldTest extends TestCase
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
        imageline($image, 10, 50, 290, 60, imagecolorallocate($image, 0, 0, 0));
        ob_start();
        imagepng($image);

        return 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
    }

    public function test_members_add_photos_and_share_only_chosen_ones_with_the_customer(): void
    {
        Storage::fake('local');
        $account = CustomerAccount::factory()->create();
        $project = Project::factory()->create(['customer_account_id' => $account->id, 'client_visible' => true]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $project->members()->attach($member);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $siteOnly = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::SUPPORT]]);
        $stranger = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        $this->as($member);
        $shared = $this->post("/api/v1/projects/{$project->id}/photos", ['photo' => UploadedFile::fake()->image('roof.jpg', 400, 300), 'caption' => 'New decking', 'customer_visible' => 1], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.customer_visible', true)->json('data.id');
        $private = $this->post("/api/v1/projects/{$project->id}/photos", ['photo' => UploadedFile::fake()->image('damage.png', 200, 200)], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $this->post("/api/v1/projects/{$project->id}/photos", ['photo' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->post("/api/v1/projects/{$project->id}/photos", ['photo' => UploadedFile::fake()->create('fake.jpg', 10, 'image/jpeg')], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->getJson("/api/v1/projects/{$project->id}/field")->assertOk()->assertJsonCount(2, 'data.photos');
        $this->get("/api/v1/projects/{$project->id}/photos/{$private}")->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->as($outsider);
        $this->getJson("/api/v1/projects/{$project->id}/field")->assertNotFound();
        $this->getJson("/api/v1/projects/{$project->id}/photos/{$shared}")->assertNotFound();

        $this->as($customer);
        $this->getJson("/api/v1/portal/projects/{$project->id}/field")->assertOk()->assertJsonCount(1, 'data.photos')->assertJsonPath('data.photos.0.caption', 'New decking')
            ->assertJsonMissingPath('data.photos.0.uploaded_by');
        $this->get("/api/v1/portal/projects/{$project->id}/photos/{$shared}")->assertOk();
        $this->getJson("/api/v1/portal/projects/{$project->id}/photos/{$private}")->assertNotFound();
        foreach ([$siteOnly, $stranger] as $denied) {
            $this->as($denied);
            $this->getJson("/api/v1/portal/projects/{$project->id}/photos/{$shared}")->assertStatus($denied === $siteOnly ? 403 : 404);
        }

        // Only the uploader or a project manager removes a photo, and it asks for DELETE.
        $this->as($manager);
        $this->patchJson("/api/v1/projects/{$project->id}/photos/{$shared}", ['caption' => 'Finished deck', 'customer_visible' => false])->assertOk();
        $this->deleteJson("/api/v1/projects/{$project->id}/photos/{$private}", ['confirmation' => 'nope'])->assertUnprocessable();
        $this->deleteJson("/api/v1/projects/{$project->id}/photos/{$private}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->as($customer);
        $this->getJson("/api/v1/portal/projects/{$project->id}/field")->assertJsonCount(0, 'data.photos');
        $this->assertCount(1, Storage::disk('local')->files('project-photos'));
    }

    public function test_the_gallery_gets_a_small_copy_with_the_same_access_rules(): void
    {
        Storage::fake('local');
        $account = CustomerAccount::factory()->create();
        $project = Project::factory()->create(['customer_account_id' => $account->id, 'client_visible' => true]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $project->members()->attach($member);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);

        $this->as($member);
        $photo = $this->post("/api/v1/projects/{$project->id}/photos", ['photo' => UploadedFile::fake()->image('roof.png', 1600, 1200)], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $small = $this->get("/api/v1/projects/{$project->id}/photos/{$photo}?size=thumb")->assertOk()->assertHeader('Content-Type', 'image/jpeg')->streamedContent();
        $this->assertSame([640, 480], array_slice(getimagesizefromstring($small), 0, 2));
        $this->assertSame([1600, 1200], array_slice(getimagesizefromstring($this->get("/api/v1/projects/{$project->id}/photos/{$photo}")->assertOk()->streamedContent()), 0, 2), 'the original is untouched');

        $this->as($customer);
        $this->getJson("/api/v1/portal/projects/{$project->id}/photos/{$photo}?size=thumb")->assertNotFound();

        // A picture that can't be read is sent as it is, and deleting removes both copies.
        $this->as($member);
        $blob = DB::table('project_photos')->where('id', $photo)->value('blob_id');
        $this->deleteJson("/api/v1/projects/{$project->id}/photos/{$photo}", ['confirmation' => 'DELETE'])->assertNoContent();
        Storage::disk('local')->assertMissing(["project-photos/{$blob}", "project-photos/{$blob}-thumb"]);
        $broken = $this->post("/api/v1/projects/{$project->id}/photos", ['photo' => UploadedFile::fake()->image('roof.png', 20, 20)], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        Storage::disk('local')->put('project-photos/'.DB::table('project_photos')->where('id', $broken)->value('blob_id'), 'not a picture');
        $this->assertSame('not a picture', $this->get("/api/v1/projects/{$project->id}/photos/{$broken}?size=thumb")->assertOk()->streamedContent());
    }

    public function test_customers_and_staff_sign_off_work_with_a_drawn_signature(): void
    {
        $account = CustomerAccount::factory()->create();
        $project = Project::factory()->create(['customer_account_id' => $account->id, 'client_visible' => true]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $project->members()->attach($member);
        $task = new Task(['name' => 'Final walk-through', 'status' => 'in_progress', 'client_visible' => true]);
        $task->project_id = $project->id;
        $task->save();
        $hidden = new Task(['name' => 'Internal punch list', 'status' => 'in_progress', 'client_visible' => false]);
        $hidden->project_id = $project->id;
        $hidden->save();
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);

        $this->as($customer);
        $base = ['name' => 'Jamie Morgan', 'signature' => $this->signature(), 'agree' => true];
        $this->postJson("/api/v1/portal/projects/{$project->id}/signoffs", ['agree' => false] + $base)->assertUnprocessable()->assertJsonValidationErrors('agree');
        $this->postJson("/api/v1/portal/projects/{$project->id}/signoffs", ['signature' => 'data:image/png;base64,AAAA'] + $base)->assertUnprocessable()->assertJsonValidationErrors('signature');
        $this->postJson("/api/v1/portal/projects/{$project->id}/signoffs", ['task_id' => $hidden->id] + $base)->assertUnprocessable()->assertJsonValidationErrors('task_id');
        $this->postJson("/api/v1/portal/projects/{$project->id}/signoffs", ['task_id' => $task->id, 'notes' => 'Looks great'] + $base)->assertCreated()
            ->assertJsonPath('data.task.name', 'Final walk-through')->assertJsonMissingPath('data.signer_ip');
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $member->id, 'kind' => 'project.signoff']);
        $this->getJson("/api/v1/portal/projects/{$project->id}/field")->assertJsonCount(1, 'data.signoffs')->assertJsonCount(1, 'data.tasks');

        $this->as($member);
        $this->postJson("/api/v1/projects/{$project->id}/signoffs", ['name' => 'Jordan Ellis', 'signature' => $this->signature(), 'agree' => true, 'task_id' => $hidden->id])->assertCreated()
            ->assertJsonPath('data.signer_role', 'staff');
        $this->getJson("/api/v1/projects/{$project->id}/field")->assertJsonCount(2, 'data.signoffs')->assertJsonPath('data.signoffs.1.signer_ip', '127.0.0.1');
        $this->assertSame(2, DB::table('project_activities')->where('action', 'signoff.signed')->count());
    }
}
