<?php

namespace Tests\Feature;

use App\Models\Agreement;
use App\Models\ContractType;
use App\Models\CustomerAccount;
use App\Models\CustomField;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CompleteLegacyContractsTest extends TestCase
{
    use RefreshDatabase;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.legacy' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        $s = Schema::connection('legacy');
        $s->create('tblcontracts_types', function (Blueprint $t): void {
            $t->increments('id');
            $t->string('name');
        });
        $s->create('tblcustomfields', function (Blueprint $t): void {
            $t->increments('id');
            $t->string('fieldto');
            $t->string('name');
            $t->string('type');
            $t->integer('active')->default(1);
        });
        $s->create('tblcontracts', function (Blueprint $t): void {
            $t->increments('id');
            $t->text('description')->nullable();
            $t->integer('contract_type')->nullable();
            $t->integer('project_id')->nullable();
            $t->integer('signed')->default(0);
            $t->integer('marked_as_signed')->default(0);
            $t->string('map_link')->nullable();
        });
        $this->account = CustomerAccount::factory()->create();
    }

    private function contract(int $legacyId, array $values = []): Agreement
    {
        $contract = new Agreement;
        $contract->forceFill($values + ['kind' => 'contract', 'created_by' => User::factory()->create()->id, 'title' => 'Roof', 'content' => 'Terms', 'status' => 'sent', 'customer_account_id' => $this->account->id, 'value_cents' => 1000])->save();
        $this->remember('contracts', $legacyId, 'agreements', $contract->id);

        return $contract;
    }

    private function remember(string $source, int $id, string $target, int $newId): void
    {
        DB::table('legacy_records')->insert(['source' => $source, 'source_id' => $id, 'target' => $target, 'target_id' => $newId, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_it_fills_in_only_what_is_empty_and_a_repeat_changes_nothing(): void
    {
        $legacy = DB::connection('legacy');
        $legacy->table('tblcontracts_types')->insert([['id' => 3, 'name' => 'Roofing Contract'], ['id' => 4, 'name' => 'Solar &amp; Battery']]);
        $legacy->table('tblcustomfields')->insert([
            ['id' => 1, 'fieldto' => 'contracts', 'name' => 'Permit Number', 'type' => 'input'],
            ['id' => 2, 'fieldto' => 'contracts', 'name' => 'Scope Of Work', 'type' => 'textarea'],
            ['id' => 3, 'fieldto' => 'contracts', 'name' => 'Property City', 'type' => 'input'],
            ['id' => 4, 'fieldto' => 'invoice', 'name' => 'PO', 'type' => 'input'],
        ]);
        CustomField::create(['record_type' => 'contract', 'name' => 'Property City', 'type' => 'text', 'position' => 1]);
        $project = Project::factory()->create(['customer_account_id' => $this->account->id]);
        $foreign = Project::factory()->create();
        $this->remember('projects', 7, 'projects', $project->id);
        $this->remember('projects', 8, 'projects', $foreign->id);
        $own = ContractType::create(['name' => 'Chosen here']);

        $empty = $this->contract(20);
        $edited = $this->contract(21, ['contract_type_id' => $own->id, 'description' => 'Written here']);
        $paper = $this->contract(22, ['status' => 'accepted', 'accepted_at' => '2025-02-03 10:00:00']);
        $legacy->table('tblcontracts')->insert([
            ['id' => 20, 'description' => 'Two layers<br>Rush', 'contract_type' => 3, 'project_id' => 7, 'marked_as_signed' => 0, 'map_link' => 'https://maps.example/x'],
            ['id' => 21, 'description' => 'Old words', 'contract_type' => 3, 'project_id' => 8, 'marked_as_signed' => 0, 'map_link' => null],
            ['id' => 22, 'description' => '', 'contract_type' => 4, 'project_id' => 0, 'marked_as_signed' => 1, 'map_link' => null],
            ['id' => 99, 'description' => 'Never imported', 'contract_type' => 3, 'project_id' => 7, 'marked_as_signed' => 0, 'map_link' => null],
        ]);

        $this->artisan('crm:complete-legacy-contracts --dry-run')->assertSuccessful();
        $this->assertSame(1, ContractType::count());
        $this->assertNull($empty->refresh()->description);

        $this->artisan('crm:complete-legacy-contracts')->assertSuccessful();
        $empty->refresh();
        $this->assertSame('Roofing Contract', $empty->contractType->name);
        $this->assertSame($project->id, $empty->project_id);
        $this->assertSame("Two layers\nRush\nMap: https://maps.example/x", $empty->description);
        $this->assertSame([$own->id, 'Written here', null], [$edited->refresh()->contract_type_id, $edited->description, $edited->project_id]);
        $this->assertSame('Solar & Battery', $paper->refresh()->contractType->name);
        $this->assertEquals($paper->accepted_at, $paper->marked_signed_at);
        $this->assertSame(['Permit Number' => 'text', 'Property City' => 'text', 'Scope Of Work' => 'textarea'],
            CustomField::where('record_type', 'contract')->orderBy('name')->pluck('type', 'name')->all());

        $empty->forceFill(['description' => 'Changed by staff'])->save();
        $before = [ContractType::count(), CustomField::count(), Agreement::orderBy('id')->get()->toArray()];
        $this->artisan('crm:complete-legacy-contracts')->assertSuccessful();
        $this->assertEquals($before, [ContractType::count(), CustomField::count(), Agreement::orderBy('id')->get()->toArray()]);
    }

    public function test_it_refuses_this_applications_own_database(): void
    {
        $this->artisan('crm:complete-legacy-contracts', ['--connection' => config('database.default')])->assertFailed();
    }
}
