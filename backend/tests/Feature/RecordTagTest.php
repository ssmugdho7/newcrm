<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\RecordTag;
use App\Models\SupportTicket;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RecordTagTest extends TestCase
{
    use RefreshDatabase;

    private function staff(array $permissions = []): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'permissions' => $permissions]);
    }

    private function save(string $type, int $id, array $tags)
    {
        return $this->putJson('/api/v1/record-tags/record', ['record_type' => $type, 'record_id' => $id, 'tags' => $tags]);
    }

    public function test_project_tags_follow_access_to_the_project(): void
    {
        $project = Project::factory()->create();
        $url = "/api/v1/record-tags/record?record_type=project&record_id={$project->id}";

        Sanctum::actingAs($this->staff());
        $this->getJson($url)->assertNotFound();
        $this->save('project', $project->id, ['Roof'])->assertNotFound();

        $member = $this->staff();
        $project->members()->attach($member->id);
        Sanctum::actingAs($member);
        $this->getJson($url)->assertOk()->assertJsonPath('data', [])->assertJsonPath('meta.editable', false);
        $this->save('project', $project->id, ['Roof'])->assertForbidden();

        Sanctum::actingAs($this->staff([Permissions::PROJECTS_MANAGE]));
        $this->save('project', $project->id, [' Roof ', 'roof', 'Gutters  repair', 'Roof'])->assertOk()->assertJsonPath('data', ['Gutters repair', 'Roof']);
        $this->save('project', $project->id, ['Gutters repair', 'Siding'])->assertOk()->assertJsonPath('data', ['Gutters repair', 'Siding']);
        $this->save('project', $project->id, array_map(fn ($n) => "t{$n}", range(1, 21)))->assertJsonValidationErrors('tags');
        $this->save('project', $project->id, [str_repeat('x', 41)])->assertJsonValidationErrors('tags.0');
        $this->save('project', $project->id, [])->assertOk()->assertJsonPath('data', []);
        $this->assertSame(0, RecordTag::count());

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $project->customer_account_id]));
        $this->getJson($url)->assertForbidden();
        $this->save('project', $project->id, ['x'])->assertForbidden();
        $this->getJson('/api/v1/record-tags?record_type=project')->assertForbidden();
    }

    public function test_lists_filter_by_tag_for_staff_only(): void
    {
        $tagged = Project::factory()->create(['name' => 'Tagged deck', 'client_visible' => true]);
        $other = Project::factory()->create(['name' => 'Plain kitchen', 'customer_account_id' => $tagged->customer_account_id, 'client_visible' => true]);
        $account = CustomerAccount::find($tagged->customer_account_id);
        RecordTag::replace('project', $tagged->id, ['decking']);
        RecordTag::replace('customer', $account->id, ['decking']);
        // The same id on another kind of record doesn't count.
        RecordTag::replace('task', $other->id, ['decking']);

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->getJson('/api/v1/projects?tag=decking')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Tagged deck');
        $this->getJson('/api/v1/projects?tag=nothing')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/customers?tag=decking')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/record-tags?record_type=project')->assertOk()->assertExactJson(['data' => [['tag' => 'decking', 'uses' => 1]]]);

        // A customer's own list ignores the tag, so they can't find out what staff tagged.
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]));
        $this->getJson('/api/v1/portal/projects?tag=decking')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_documents_agreements_and_tickets_need_their_own_access(): void
    {
        $account = CustomerAccount::factory()->create();
        $contract = new Agreement;
        $contract->forceFill(['kind' => 'contract', 'status' => 'draft', 'title' => 'Roof', 'content' => 'Terms', 'value_cents' => 100,
            'customer_account_id' => $account->id, 'created_by' => $this->staff()->id, 'revision' => 1])->save();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $ticket = SupportTicket::create(['subject' => 'Leak', 'status' => 'open', 'customer_account_id' => $account->id, 'contact_id' => $contact->id]);

        Sanctum::actingAs($this->staff([Permissions::SALES_VIEW]));
        $this->getJson("/api/v1/record-tags/record?record_type=contract&record_id={$contract->id}")->assertOk()->assertJsonPath('meta.editable', false);
        $this->save('contract', $contract->id, ['Signed'])->assertForbidden();
        $this->getJson("/api/v1/record-tags/record?record_type=proposal&record_id={$contract->id}")->assertNotFound();
        $this->getJson("/api/v1/record-tags/record?record_type=ticket&record_id={$ticket->id}")->assertNotFound();

        Sanctum::actingAs($this->staff([Permissions::SALES_MANAGE]));
        $this->save('contract', $contract->id, ['Signed'])->assertOk();
        $this->getJson('/api/v1/agreements?tag=Signed')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/agreements?tag=Leak')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/record-tags?record_type=agreements')->assertOk()->assertJsonPath('data.0.tag', 'Signed');
        $this->getJson('/api/v1/record-tags?record_type=sales')->assertOk()->assertJsonPath('data', []);

        Sanctum::actingAs($this->staff());
        $this->getJson('/api/v1/record-tags?record_type=contract')->assertForbidden();
        $this->getJson('/api/v1/record-tags?record_type=sales')->assertForbidden();
        $this->getJson('/api/v1/record-tags?record_type=customer')->assertForbidden();

        Sanctum::actingAs($this->staff([Permissions::SUPPORT_MANAGE]));
        $this->save('ticket', $ticket->id, ['Leak'])->assertOk()->assertJsonPath('data', ['Leak']);
        $this->getJson('/api/v1/support/tickets?tag=Leak')->assertOk()->assertJsonCount(1, 'data');

        Sanctum::actingAs($contact);
        $this->getJson("/api/v1/record-tags/record?record_type=ticket&record_id={$ticket->id}")->assertForbidden();
        $this->getJson('/api/v1/support/tickets?tag=nothing')->assertOk()->assertJsonCount(1, 'data');
    }
}
