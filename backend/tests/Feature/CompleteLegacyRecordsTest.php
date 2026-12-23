<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CompleteLegacyRecordsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.legacy' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        $schema = Schema::connection('legacy');
        $schema->create('tblclients', function (Blueprint $table): void {
            $table->increments('userid');
            $table->integer('active')->default(1);
            foreach (['company', 'website', 'address', 'city', 'state', 'zip'] as $text) {
                $table->string($text)->nullable();
            }
        });
        $schema->create('tblcontacts', function (Blueprint $table): void {
            $table->increments('id');
            $table->integer('userid');
            $table->integer('is_primary')->default(1);
            $table->string('last_login')->nullable();
        });
        $schema->create('tblstaff', function (Blueprint $table): void {
            $table->increments('staffid');
            $table->string('last_login')->nullable();
        });
    }

    private function remember(string $source, int $id, string $target, int $newId): void
    {
        DB::table('legacy_records')->insert(['source' => $source, 'source_id' => $id, 'target' => $target, 'target_id' => $newId, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_customers_get_what_the_import_left_behind_once(): void
    {
        $bay = CustomerAccount::factory()->create(['billing_address' => "PO Box 9\nTampa, FL 33602"]);
        $ana = CustomerAccount::factory()->create(['billing_address' => "2 Oak St\nMiami, FL 33101"]);
        $first = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $bay->id]);
        $main = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $bay->id, 'last_login_at' => '2026-12-22 10:00:00']);
        $legacy = DB::connection('legacy');
        $legacy->table('tblclients')->insert([
            ['userid' => 1, 'active' => 0, 'company' => 'Bay LLC', 'website' => 'bay.example', 'address' => '1 Bay Rd', 'city' => 'Tampa', 'state' => 'FL', 'zip' => '33602'],
            ['userid' => 2, 'active' => 1, 'company' => '', 'website' => 'not a site', 'address' => '2 Oak St.', 'city' => 'Miami', 'state' => 'FL', 'zip' => '33101'],
        ]);
        $legacy->table('tblcontacts')->insert([['id' => 1, 'userid' => 1, 'is_primary' => 0, 'last_login' => '2026-07-01 09:00:00'], ['id' => 2, 'userid' => 1, 'is_primary' => 1, 'last_login' => '2026-07-02 09:00:00']]);
        $this->remember('clients', 1, 'customer_accounts', $bay->id);
        $this->remember('clients', 2, 'customer_accounts', $ana->id);
        $this->remember('contacts', 1, 'users', $first->id);
        $this->remember('contacts', 2, 'users', $main->id);

        $this->artisan('crm:complete-legacy-records', ['--dry-run' => true])->expectsOutputToContain('nothing was saved')->assertSuccessful();
        $this->assertNull($bay->refresh()->kind);
        $this->artisan('crm:complete-legacy-records')->assertSuccessful();
        $bay->refresh();
        $this->assertSame(['business', 'https://bay.example', "1 Bay Rd\nTampa, FL 33602", $main->id], [$bay->kind, $bay->website, $bay->service_address, $bay->primary_contact_id]);
        $this->assertNotNull($bay->disabled_at);
        $ana->refresh();
        $this->assertSame(['home', null, null, null], [$ana->kind, $ana->website, $ana->service_address, $ana->disabled_at]);
        // 9 AM in New York. A sign-in here is newer and stays.
        $this->assertSame('2026-07-01 13:00:00', $first->refresh()->last_login_at->toDateTimeString());
        $this->assertSame('2026-12-22 10:00:00', $main->refresh()->last_login_at->toDateTimeString());

        // Somebody turns the customer on again. A repeat leaves that alone.
        $bay->forceFill(['disabled_at' => null, 'website' => null])->save();
        $this->artisan('crm:complete-legacy-records')->assertSuccessful();
        $this->assertNull($bay->refresh()->disabled_at);
        $this->assertNull($bay->website);
    }
}
