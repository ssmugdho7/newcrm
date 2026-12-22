<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadForm;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LeadFormTest extends TestCase
{
    use RefreshDatabase;

    private function makeForm(User $admin, array $overrides = []): array
    {
        Sanctum::actingAs($admin);

        return $this->postJson('/api/v1/lead-forms', $overrides + [
            'name' => 'Kitchen quote',
            'source' => 'website',
            'status' => 'new',
            'fields' => [['name' => 'email', 'required' => true], ['name' => 'phone'], ['name' => 'description']],
            'success_message' => 'Thanks, we will call you.',
        ])->assertCreated()->json('data');
    }

    public function test_administrators_build_forms_and_staff_cannot(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $form = $this->makeForm($admin, ['assignee_ids' => [$staff->id]]);
        $this->assertSame(40, strlen($form['key']));
        $this->assertSame([['name' => 'email', 'required' => true], ['name' => 'phone', 'required' => false], ['name' => 'description', 'required' => false]], $form['fields']);

        $this->patchJson("/api/v1/lead-forms/{$form['id']}", ['fields' => [['name' => 'nope']]])->assertUnprocessable();
        $this->patchJson("/api/v1/lead-forms/{$form['id']}", ['source' => 'missing'])->assertUnprocessable();
        $this->patchJson("/api/v1/lead-forms/{$form['id']}", ['submit_label' => 'Get my quote'])->assertOk()->assertJsonPath('data.submit_label', 'Get my quote');

        Sanctum::actingAs($staff);
        $this->getJson('/api/v1/lead-forms')->assertForbidden();
        $this->postJson('/api/v1/lead-forms', ['name' => 'x'])->assertForbidden();

        Sanctum::actingAs($admin);
        $this->deleteJson("/api/v1/lead-forms/{$form['id']}", ['confirmation' => 'delete'])->assertUnprocessable();
        $this->deleteJson("/api/v1/lead-forms/{$form['id']}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson("/api/v1/public/lead-forms/{$form['key']}")->assertNotFound();
    }

    public function test_a_form_gives_its_leads_to_everyone_chosen(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        [$ana, $ben, $gone] = User::factory()->count(3)->create(['role' => UserRole::Staff])->all();
        $form = $this->makeForm($admin, ['assignee_ids' => [$ana->id, $ben->id, $gone->id]]);
        $this->assertCount(3, $form['assignees']);
        // Saving other settings leaves the people alone, and somebody who left gets no new leads.
        $this->patchJson("/api/v1/lead-forms/{$form['id']}", ['name' => 'Bath quote'])->assertOk()->assertJsonCount(3, 'data.assignees');
        $gone->forceFill(['disabled_at' => now()])->save();
        $this->app['auth']->forgetGuards();
        $this->postJson("/api/v1/public/lead-forms/{$form['key']}", ['name' => 'Pat', 'email' => 'pat@example.test'])->assertCreated();

        $this->assertEqualsCanonicalizing([$ana->id, $ben->id], Lead::sole()->assignees()->pluck('users.id')->all());
        foreach ([[$ana, 1], [$ben, 1], [$gone, 0]] as [$person, $notices]) {
            $this->assertSame($notices, CrmNotification::query()->where('user_id', $person->id)->where('kind', 'lead.web_form')->count());
        }
        Sanctum::actingAs($admin);
        $this->patchJson("/api/v1/lead-forms/{$form['id']}", ['assignee_ids' => []])->assertOk()->assertJsonCount(0, 'data.assignees');
    }

    public function test_visitors_submit_a_lead_that_is_assigned_and_announced(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $form = $this->makeForm($admin, ['assignee_ids' => [$staff->id]]);
        $this->app['auth']->forgetGuards();

        $this->getJson("/api/v1/public/lead-forms/{$form['key']}")->assertOk()
            ->assertJsonPath('data.name', 'Kitchen quote')
            ->assertJsonPath('data.fields.0', ['name' => 'email', 'label' => 'Email', 'required' => true])
            ->assertJsonMissingPath('data.source')->assertJsonMissingPath('data.assignees');

        $url = "/api/v1/public/lead-forms/{$form['key']}";
        $this->postJson($url, ['name' => 'Pat Visitor'])->assertJsonValidationErrors('email');
        $this->postJson($url, ['name' => 'Pat Visitor', 'email' => 'pat@example.test', 'phone' => '555-0100', 'description' => 'New cabinets', 'company' => 'ignored'])
            ->assertCreated()->assertJsonPath('data.message', 'Thanks, we will call you.');

        $lead = Lead::query()->where('email', 'pat@example.test')->sole();
        $this->assertSame(['website', 'new', null, $form['id'], $admin->id], [$lead->source, $lead->status, $lead->company, $lead->lead_form_id, $lead->created_by]);
        $this->assertSame('New cabinets', $lead->description);
        $this->assertSame([$staff->id], $lead->assignees()->pluck('users.id')->all());
        $this->assertTrue(CrmNotification::query()->where('user_id', $staff->id)->where('kind', 'lead.web_form')->exists());
        $this->assertSame(1, LeadForm::find($form['id'])->submissions);

        // Duplicates are allowed by default.
        $this->postJson($url, ['name' => 'Pat Visitor', 'email' => 'pat@example.test'])->assertCreated();
        $this->assertSame(2, Lead::query()->where('email', 'pat@example.test')->count());

        // Honeypot submissions look successful but save nothing.
        $this->postJson($url, ['name' => 'Bot', 'email' => 'bot@example.test', 'company_website' => 'http://spam.test'])->assertCreated();
        $this->assertFalse(Lead::query()->where('email', 'bot@example.test')->exists());
    }

    public function test_returning_visitors_become_a_note_when_duplicates_are_off_and_paused_forms_are_closed(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['leads.view_all']]);
        $form = $this->makeForm($admin, ['allow_duplicates' => false]);
        $existing = Lead::factory()->create(['email' => 'sam@example.test', 'created_by' => $admin->id]);
        $this->app['auth']->forgetGuards();

        $this->postJson("/api/v1/public/lead-forms/{$form['key']}", ['name' => 'Sam', 'email' => 'sam@example.test', 'description' => 'Still interested'])->assertCreated();
        $this->assertSame(1, Lead::query()->where('email', 'sam@example.test')->count());
        $this->assertStringContainsString('Still interested', $existing->notes()->sole()->body);
        // No assignee on the form: lead managers and administrators hear about it.
        $this->assertSame([$admin->id, $manager->id], CrmNotification::query()->where('kind', 'lead.web_form')->orderBy('user_id')->pluck('user_id')->all());

        LeadForm::query()->whereKey($form['id'])->update(['is_active' => false]);
        $this->getJson("/api/v1/public/lead-forms/{$form['key']}")->assertNotFound();
        $this->postJson("/api/v1/public/lead-forms/{$form['key']}", ['name' => 'Late', 'email' => 'late@example.test'])->assertNotFound();
    }
}
