<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\CustomField;
use App\Models\CustomFieldReveal;
use App\Models\CustomFieldValue;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomFieldTest extends TestCase
{
    use RefreshDatabase;

    private function staff(array $permissions = []): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'permissions' => $permissions]);
    }

    private function field(string $record, string $name, array $extra = []): CustomField
    {
        return CustomField::create(['record_type' => $record, 'name' => $name, 'type' => 'text', ...$extra]);
    }

    private function fill(CustomField $field, int $record, string $value): void
    {
        CustomFieldValue::create(['custom_field_id' => $field->id, 'record_id' => $record, 'value' => $value]);
    }

    private function url(string $type, int $id, string $path = 'custom-field-values'): string
    {
        return "/api/v1/{$path}?record_type={$type}&record_id={$id}";
    }

    private function agreement(CustomerAccount $account, string $status): Agreement
    {
        $agreement = new Agreement;
        $agreement->forceFill(['kind' => 'contract', 'status' => $status, 'title' => 'Roof', 'content' => 'Terms', 'value_cents' => 100,
            'customer_account_id' => $account->id, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id, 'revision' => 1])->save();

        return $agreement;
    }

    public function test_administrators_define_fields_and_nobody_else(): void
    {
        $input = ['record_type' => 'project', 'type' => 'select', 'name' => 'HOA', 'options' => ['Yes', 'No']];
        Sanctum::actingAs($this->staff(Permissions::keys()));
        $this->getJson('/api/v1/custom-fields')->assertForbidden();
        $this->postJson('/api/v1/custom-fields', $input)->assertForbidden();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $id = $this->postJson('/api/v1/custom-fields', $input)->assertCreated()->assertJsonPath('data.options', ['Yes', 'No'])->json('data.id');
        $this->postJson('/api/v1/custom-fields', ['options' => []] + $input)->assertJsonValidationErrors('options');
        $this->postJson('/api/v1/custom-fields', ['record_type' => 'vendor'] + $input)->assertJsonValidationErrors('record_type');
        $this->postJson('/api/v1/custom-fields', ['record_type' => 'customer', 'customer_visible' => true] + $input)->assertJsonValidationErrors('customer_visible');
        $this->patchJson("/api/v1/custom-fields/{$id}", ['name' => 'HOA', 'options' => ['Yes'], 'customer_visible' => true, 'sensitive' => true])->assertJsonValidationErrors('customer_visible');
        $this->patchJson("/api/v1/custom-fields/{$id}", ['name' => 'HOA approval', 'options' => ['Yes'], 'hidden' => true, 'type' => 'text'])
            ->assertOk()->assertJsonPath('data.name', 'HOA approval')->assertJsonPath('data.type', 'select');
    }

    public function test_project_fields_follow_access_to_the_project(): void
    {
        $project = Project::factory()->create(['client_visible' => true]);
        $apn = $this->field('project', 'APN');
        $hidden = $this->field('project', 'Old', ['hidden' => true]);
        $other = $this->field('task', 'Hours');
        $this->fill($apn, $project->id, '12-34');
        $this->fill($hidden, $project->id, 'gone');
        $body = fn (array $values) => ['record_type' => 'project', 'record_id' => $project->id, 'values' => $values];

        Sanctum::actingAs($this->staff());
        $this->getJson($this->url('project', $project->id))->assertNotFound();
        $this->putJson('/api/v1/custom-field-values', $body([$apn->id => 'x']))->assertNotFound();

        $member = $this->staff();
        $project->members()->attach($member->id);
        Sanctum::actingAs($member);
        $this->getJson($this->url('project', $project->id))->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.value', '12-34')->assertJsonPath('meta.editable', false);
        $this->putJson('/api/v1/custom-field-values', $body([$apn->id => 'x']))->assertForbidden();

        Sanctum::actingAs($this->staff([Permissions::PROJECTS_MANAGE]));
        $this->putJson('/api/v1/custom-field-values', $body([$apn->id => ' 56-78 ']))->assertOk()->assertJsonPath('data.0.value', '56-78');
        $this->putJson('/api/v1/custom-field-values', $body([$hidden->id => 'x', $other->id => '1']))
            ->assertJsonValidationErrors(["values.{$hidden->id}", "values.{$other->id}"]);
        $this->assertNotSame('56-78', CustomFieldValue::query()->where('custom_field_id', $apn->id)->toBase()->value('value'));
        $this->putJson('/api/v1/custom-field-values', $body([$apn->id => '']))->assertOk()->assertJsonPath('data.0.filled', false);
        $this->assertSame(1, CustomFieldValue::count());

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $project->customer_account_id]));
        $this->getJson($this->url('project', $project->id))->assertForbidden();
        $this->putJson('/api/v1/custom-field-values', $body([$apn->id => 'x']))->assertForbidden();
    }

    public function test_each_record_type_needs_its_own_grant(): void
    {
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $contract = $this->agreement($account, 'draft');
        $person = $this->staff();
        $records = [
            ['customer', $account->id, Permissions::CUSTOMERS_MANAGE], ['contact', $contact->id, Permissions::CUSTOMERS_MANAGE],
            ['contract', $contract->id, Permissions::SALES_MANAGE], ['staff', $person->id, Permissions::HR_MANAGE],
        ];
        foreach ($records as [$type, $id, $grant]) {
            $field = $this->field($type, 'Extra');
            $body = ['record_type' => $type, 'record_id' => $id, 'values' => [$field->id => 'x']];
            Sanctum::actingAs($this->staff());
            $this->getJson($this->url($type, $id))->assertForbidden();
            $this->putJson('/api/v1/custom-field-values', $body)->assertForbidden();
            Sanctum::actingAs($this->staff([$grant]));
            $this->putJson('/api/v1/custom-field-values', $body)->assertOk()->assertJsonPath('data.0.value', 'x');
        }
        // The kind must match the record, so a contact's id can't be read as staff and a contract's not as a proposal.
        Sanctum::actingAs($this->staff([Permissions::HR_MANAGE, Permissions::SALES_VIEW]));
        $this->getJson($this->url('staff', $contact->id))->assertNotFound();
        $this->getJson($this->url('proposal', $contract->id))->assertNotFound();
        $this->putJson('/api/v1/custom-field-values', ['record_type' => 'contract', 'record_id' => $contract->id, 'values' => [1 => 'x']])->assertForbidden();

        // The creator of a standalone to-do may fill in its fields.
        $creator = $this->staff();
        $task = new Task;
        $task->forceFill(['name' => 'Call back', 'status' => 'not_started', 'client_visible' => false, 'created_by' => $creator->id])->save();
        Sanctum::actingAs($creator);
        $this->getJson($this->url('task', $task->id))->assertOk()->assertJsonPath('meta.editable', true);
    }

    public function test_values_are_checked_and_old_choices_survive(): void
    {
        $project = Project::factory()->create();
        $cost = $this->field('project', 'Cost', ['type' => 'number']);
        $day = $this->field('project', 'Start', ['type' => 'date']);
        $one = $this->field('project', 'HOA', ['type' => 'select', 'options' => ['Yes', 'No']]);
        $many = $this->field('project', 'Pay by', ['type' => 'multiselect', 'options' => ['Cash', 'Zelle']]);
        $this->fill($one, $project->id, 'Maybe');
        $this->fill($many, $project->id, "Cash\nBarter");
        Sanctum::actingAs($this->staff([Permissions::PROJECTS_MANAGE]));
        $save = fn (array $values) => $this->putJson('/api/v1/custom-field-values', ['record_type' => 'project', 'record_id' => $project->id, 'values' => $values]);

        $save([$cost->id => '1,200', $day->id => '2026-02-30', $one->id => 'Nope', $many->id => ['Gold']])
            ->assertJsonValidationErrors(["values.{$cost->id}", "values.{$day->id}", "values.{$one->id}", "values.{$many->id}"]);
        $save([$cost->id => ['x'], $many->id => 'Cash'])->assertJsonValidationErrors(["values.{$cost->id}", "values.{$many->id}"]);
        $save([$cost->id => '1200.50', $day->id => '2026-02-28', $one->id => 'Maybe', $many->id => ['Barter', 'Zelle']])->assertOk()
            ->assertJsonPath('data.0.value', '1200.50')->assertJsonPath('data.2.value', 'Maybe')->assertJsonPath('data.3.value', "Barter\nZelle");
        $save([$many->id => []])->assertOk()->assertJsonPath('data.3.filled', false);
    }

    public function test_sensitive_values_are_masked_and_looking_is_recorded(): void
    {
        $person = $this->staff();
        $bank = $this->field('staff', 'Banking info', ['sensitive' => true]);
        $this->fill($bank, $person->id, 'Harbor Bank 000123');

        Sanctum::actingAs($this->staff());
        $this->postJson("/api/v1/custom-fields/{$bank->id}/reveal", ['record_id' => $person->id])->assertForbidden();

        $hr = $this->staff([Permissions::HR_MANAGE]);
        Sanctum::actingAs($hr);
        $this->getJson($this->url('staff', $person->id))->assertOk()->assertJsonPath('data.0.filled', true)->assertJsonPath('data.0.value', null)->assertDontSee('000123');
        $this->assertSame(0, CustomFieldReveal::count());
        $this->postJson("/api/v1/custom-fields/{$bank->id}/reveal", ['record_id' => $person->id])->assertOk()->assertJsonPath('data.value', 'Harbor Bank 000123');
        $this->assertSame($hr->id, CustomFieldReveal::sole()->viewer_id);
    }

    public function test_customers_see_only_fields_marked_for_them_on_their_own_records(): void
    {
        $project = Project::factory()->create(['client_visible' => true]);
        $account = CustomerAccount::find($project->customer_account_id);
        $this->fill($this->field('project', 'APN', ['customer_visible' => true]), $project->id, '12-34');
        $this->fill($this->field('project', 'Margin'), $project->id, '40%');
        $this->fill($this->field('project', 'Retired', ['customer_visible' => true, 'hidden' => true]), $project->id, 'x');
        $this->fill($this->field('project', 'Secret', ['customer_visible' => true, 'sensitive' => true]), $project->id, 'x');
        $this->field('project', 'Empty', ['customer_visible' => true]);
        $draft = $this->agreement($account, 'draft');
        $sent = $this->agreement($account, 'sent');

        $url = $this->url('project', $project->id, 'portal/custom-fields');
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]));
        $this->getJson($url)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'APN')->assertJsonPath('data.0.value', '12-34');
        $this->getJson($this->url('contract', $sent->id, 'portal/custom-fields'))->assertOk();
        $this->getJson($this->url('contract', $draft->id, 'portal/custom-fields'))->assertNotFound();
        $this->getJson($this->url('customer', $account->id, 'portal/custom-fields'))->assertUnprocessable();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::PROJECTS]]));
        $this->getJson($this->url('contract', $sent->id, 'portal/custom-fields'))->assertForbidden();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]));
        $this->getJson($url)->assertNotFound();
        $this->getJson($this->url('contract', $sent->id, 'portal/custom-fields'))->assertNotFound();

        $project->forceFill(['client_visible' => false])->save();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]));
        $this->getJson($url)->assertNotFound();
        Sanctum::actingAs($this->staff(Permissions::keys()));
        $this->getJson($url)->assertForbidden();
    }

    public function test_what_the_customer_sees_on_a_sent_contract_is_fixed(): void
    {
        $contract = $this->agreement(CustomerAccount::factory()->create(), 'accepted');
        $total = $this->field('contract', 'Contract total', ['customer_visible' => true]);
        $note = $this->field('contract', 'Sales agent');
        $this->fill($total, $contract->id, '9,000');
        Sanctum::actingAs($this->staff([Permissions::SALES_MANAGE]));
        $save = fn (array $values) => $this->putJson('/api/v1/custom-field-values', ['record_type' => 'contract', 'record_id' => $contract->id, 'values' => $values]);

        $this->getJson($this->url('contract', $contract->id))->assertJsonPath('data.0.editable', false)->assertJsonPath('data.1.editable', true);
        $save([$total->id => '1'])->assertJsonValidationErrors("values.{$total->id}");
        $save([$total->id => ''])->assertJsonValidationErrors("values.{$total->id}");
        $save([$total->id => '9,000', $note->id => 'Sam'])->assertOk()->assertJsonPath('data.0.value', '9,000')->assertJsonPath('data.1.value', 'Sam');
    }
}
