<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\RecordNote;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RecordNoteTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private User $member;

    private User $colleague;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->project = Project::factory()->create(['client_visible' => true]);
        $this->member = User::factory()->create(['role' => UserRole::Staff]);
        $this->colleague = User::factory()->create(['role' => UserRole::Staff]);
        $this->project->members()->attach([$this->member->id, $this->colleague->id]);
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
    }

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function note(array $extra = []): array
    {
        return $extra + ['subject_type' => 'project', 'subject_id' => $this->project->id, 'title' => 'Gate', 'body' => 'Code 1234'];
    }

    private function list(): string
    {
        return "/api/v1/record-notes?subject_type=project&subject_id={$this->project->id}";
    }

    public function test_only_staff_who_can_see_the_record_use_its_notes(): void
    {
        $this->as($this->member);
        $id = $this->postJson('/api/v1/record-notes', $this->note())->assertCreated()->assertJsonPath('data.by', $this->member->name)->json('data.id');
        $this->postJson('/api/v1/record-notes', $this->note(['body' => ' ']))->assertUnprocessable();
        $this->postJson('/api/v1/record-notes', $this->note(['subject_type' => 'lead']))->assertUnprocessable();
        $this->assertSame('added a note: Gate', ProjectActivity::query()->where('action', 'note.added')->sole()->summary);

        $this->as($this->colleague);
        $this->getJson($this->list())->assertOk()->assertJsonPath('data.0.body', 'Code 1234')->assertJsonPath('data.0.can_edit', false);

        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $this->as($outsider);
        $this->getJson($this->list())->assertNotFound();
        $this->postJson('/api/v1/record-notes', $this->note())->assertNotFound();
        $this->patchJson("/api/v1/record-notes/{$id}", ['pinned' => true])->assertNotFound();
        $this->deleteJson("/api/v1/record-notes/{$id}", ['confirmation' => 'DELETE'])->assertNotFound();

        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->project->customer_account_id]);
        $this->as($customer);
        $this->getJson($this->list())->assertForbidden();
        $this->patchJson("/api/v1/record-notes/{$id}", ['pinned' => true])->assertForbidden();
    }

    public function test_customer_notes_need_access_to_customers(): void
    {
        $account = CustomerAccount::factory()->create();
        $note = ['subject_type' => 'customer', 'subject_id' => $account->id, 'body' => 'Prefers calls'];
        $this->as($this->member);
        $this->postJson('/api/v1/record-notes', $note)->assertNotFound();
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::CUSTOMERS_MANAGE]]));
        $this->postJson('/api/v1/record-notes', $note)->assertCreated()->assertJsonPath('data.title', null);
    }

    public function test_the_author_edits_everyone_pins_and_deleting_goes_to_trash(): void
    {
        $this->as($this->member);
        $first = $this->postJson('/api/v1/record-notes', $this->note())->json('data.id');
        $this->postJson('/api/v1/record-notes', $this->note(['title' => 'Newer']))->assertCreated();

        $this->as($this->colleague);
        $this->patchJson("/api/v1/record-notes/{$first}", ['body' => 'Changed'])->assertForbidden();
        $this->patchJson("/api/v1/record-notes/{$first}", ['pinned' => true])->assertOk()->assertJsonPath('data.edited_at', null);
        $this->getJson($this->list())->assertJsonPath('data.0.id', $first);
        $this->deleteJson("/api/v1/record-notes/{$first}", ['confirmation' => 'DELETE'])->assertForbidden();

        $this->as($this->member);
        $edited = $this->patchJson("/api/v1/record-notes/{$first}", ['title' => '', 'body' => 'Code 9999'])->assertOk()->assertJsonPath('data.title', null)->assertJsonPath('data.pinned', true);
        $this->assertNotNull($edited->json('data.edited_at'));
        $this->deleteJson("/api/v1/record-notes/{$first}", ['confirmation' => 'yes'])->assertUnprocessable();

        $this->as($this->admin);
        $this->deleteJson("/api/v1/record-notes/{$first}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson($this->list())->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/trash?type=note')->assertOk()->assertJsonPath('data.0.title', 'Code 9999');
        $this->postJson("/api/v1/trash/note/{$first}/restore")->assertNoContent();
        $this->getJson($this->list())->assertJsonCount(2, 'data');
    }

    public function test_a_private_note_is_only_for_its_author(): void
    {
        $this->as($this->member);
        $id = $this->postJson('/api/v1/record-notes', $this->note(['private' => true, 'title' => 'Secret']))->assertCreated()->json('data.id');
        $this->getJson($this->list())->assertJsonPath('data.0.private', true);
        $this->assertSame(0, ProjectActivity::query()->where('action', 'note.added')->count());

        foreach ([$this->colleague, $this->admin] as $other) {
            $this->as($other);
            $this->getJson($this->list())->assertOk()->assertJsonCount(0, 'data');
            $this->patchJson("/api/v1/record-notes/{$id}", ['pinned' => true])->assertNotFound();
            $this->deleteJson("/api/v1/record-notes/{$id}", ['confirmation' => 'DELETE'])->assertNotFound();
        }

        RecordNote::query()->findOrFail($id)->moveToTrash($this->member);
        $this->getJson('/api/v1/trash?type=note')->assertOk()->assertJsonPath('data.0.title', 'Private note');
    }

    public function test_notes_on_a_team_member_are_for_people_who_manage_the_team(): void
    {
        $hr = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::HR_MANAGE]]);
        $customer = User::factory()->create(['role' => UserRole::Customer]);
        $note = ['subject_type' => 'staff', 'subject_id' => $this->member->id, 'title' => 'Review', 'body' => 'Asked for more site work'];
        $list = "/api/v1/record-notes?subject_type=staff&subject_id={$this->member->id}";

        $this->as($hr);
        $id = $this->postJson('/api/v1/record-notes', $note)->assertCreated()->json('data.id');
        $this->postJson('/api/v1/record-notes', ['subject_id' => $customer->id] + $note)->assertNotFound();
        $this->getJson($list)->assertOk()->assertJsonPath('data.0.title', 'Review');

        $this->as($this->admin);
        $this->getJson($list)->assertOk()->assertJsonCount(1, 'data');

        // The person the note is about, and other staff, can't read or touch it.
        foreach ([$this->member, $this->colleague] as $user) {
            $this->as($user);
            $this->getJson($list)->assertForbidden();
            $this->postJson('/api/v1/record-notes', $note)->assertForbidden();
            $this->patchJson("/api/v1/record-notes/{$id}", ['pinned' => true])->assertForbidden();
            $this->deleteJson("/api/v1/record-notes/{$id}", ['confirmation' => 'DELETE'])->assertForbidden();
        }
        $this->as($customer);
        $this->getJson($list)->assertForbidden();
        $this->assertFalse(RecordNote::query()->findOrFail($id)->is_pinned);
    }

    public function test_personal_notes_are_only_ever_their_owners(): void
    {
        $this->as($this->member);
        $mine = "/api/v1/record-notes?subject_type=personal&subject_id={$this->member->id}";
        $id = $this->postJson('/api/v1/record-notes', ['subject_type' => 'personal', 'subject_id' => $this->member->id, 'body' => 'Call the bank', 'private' => false])
            ->assertCreated()->assertJsonPath('data.private', true)->json('data.id');
        $this->patchJson("/api/v1/record-notes/{$id}", ['private' => false, 'body' => 'Call the bank Monday'])->assertOk()->assertJsonPath('data.private', true);
        $this->postJson('/api/v1/record-notes', ['subject_type' => 'personal', 'subject_id' => $this->colleague->id, 'body' => 'x'])->assertNotFound();
        $this->getJson($mine)->assertOk()->assertJsonCount(1, 'data');

        foreach ([$this->colleague, $this->admin] as $user) {
            $this->as($user);
            $this->getJson($mine)->assertNotFound();
            $this->getJson("/api/v1/record-notes?subject_type=personal&subject_id={$user->id}")->assertOk()->assertJsonCount(0, 'data');
            $this->patchJson("/api/v1/record-notes/{$id}", ['pinned' => true])->assertNotFound();
            $this->deleteJson("/api/v1/record-notes/{$id}", ['confirmation' => 'DELETE'])->assertNotFound();
        }
    }
}
