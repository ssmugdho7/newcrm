<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LeadImportTest extends TestCase
{
    use RefreshDatabase;

    private function csv(string $content): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('leads.csv', $content);
    }

    public function test_an_administrator_checks_then_imports_a_spreadsheet(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $second = User::factory()->create(['role' => UserRole::Staff]);
        Lead::factory()->create(['email' => 'old@example.test', 'created_by' => $admin->id]);
        $file = "\xEF\xBB\xBFFull Name,Email,Phone Number,Company,Lead Value,Tags,Favourite colour\n"
            ."Ana Ortiz,ana@example.test,555-0101,Ortiz Builders,\"12,500.50\",\"roof, urgent\",blue\n"
            .",nobody@example.test,,,,,\n"
            ."Old Lead,OLD@example.test,,,,,\n"
            ."Bad Mail,not-an-email,,,,,\n"
            ."Ana Twin,ana@example.test,,,,,\n"
            ."Ben Diaz,,555-0102,,abc,,\n"
            ."Cara Lee,,,,,,\n"
            .",,,,,,\n";
        Sanctum::actingAs($admin);

        $check = $this->post('/api/v1/leads/import', ['file' => $this->csv($file), 'status' => 'new', 'source' => 'website', 'dry_run' => '1'], ['Accept' => 'application/json'])
            ->assertOk()->json('data');
        $this->assertSame([true, 2, 0, 5], [$check['dry_run'], $check['ready'], $check['created'], $check['skipped_count']]);
        $this->assertSame([3, 4, 5, 6, 7], array_column($check['skipped'], 'row'));
        $this->assertSame(['name', 'email', 'phone', 'company', 'value', 'tags'], $check['columns']);
        $this->assertSame(1, Lead::count());

        $result = $this->post('/api/v1/leads/import', ['file' => $this->csv($file), 'status' => 'new', 'source' => 'website', 'assignee_ids' => [$staff->id, $second->id]], ['Accept' => 'application/json'])
            ->assertOk()->json('data');
        $this->assertSame(2, $result['created']);
        $ana = Lead::query()->where('email', 'ana@example.test')->sole();
        $this->assertSame([1250050, ['roof', 'urgent'], 'Ortiz Builders', $admin->id], [$ana->value_cents, $ana->tags, $ana->company, $ana->created_by]);
        $this->assertEqualsCanonicalizing([$staff->id, $second->id], $ana->assignees()->pluck('users.id')->all());
        $this->assertTrue(Lead::query()->where('name', 'Cara Lee')->exists());
        $this->assertSame(1, CrmNotification::query()->where('user_id', $staff->id)->count());
        $this->assertSame(1, CrmNotification::query()->where('user_id', $second->id)->count());
    }

    public function test_only_administrators_import_and_the_file_needs_a_name_column(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['leads.view_all']]));
        $this->post('/api/v1/leads/import', ['file' => $this->csv("Name\nA\n"), 'status' => 'new', 'source' => 'website'], ['Accept' => 'application/json'])->assertForbidden();

        Sanctum::actingAs($admin);
        $this->post('/api/v1/leads/import', ['file' => $this->csv("Email\na@example.test\n"), 'status' => 'new', 'source' => 'website'], ['Accept' => 'application/json'])
            ->assertStatus(422);
        $this->post('/api/v1/leads/import', ['file' => $this->csv("Name;Email\nSemi Colon;semi@example.test\n"), 'status' => 'nope', 'source' => 'website'], ['Accept' => 'application/json'])
            ->assertJsonValidationErrors('status');
        $this->post('/api/v1/leads/import', ['file' => $this->csv("Name;Email\nSemi Colon;semi@example.test\n"), 'status' => 'new', 'source' => 'website'], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.created', 1);
        $this->assertTrue(Lead::query()->where('email', 'semi@example.test')->exists());
    }
}
