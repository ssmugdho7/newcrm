<?php

namespace Tests\Feature;

use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class CompleteLegacySalesTest extends TestCase
{
    use RefreshDatabase;

    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

    private CustomerAccount $account;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.legacy' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        $schema = Schema::connection('legacy');
        foreach (['tblestimates', 'tblinvoices'] as $name) {
            $schema->create($name, function (Blueprint $table): void {
                $table->increments('id');
                foreach (['project_id', 'sale_agent', 'status', 'include_shipping', 'cancel_overdue_reminders'] as $number) {
                    $table->integer($number)->nullable();
                }
                foreach (['reference_no', 'adminnote', 'terms', 'billing_street', 'billing_city', 'billing_state', 'billing_zip', 'shipping_street', 'shipping_city', 'shipping_state', 'shipping_zip',
                    'acceptance_firstname', 'acceptance_lastname', 'acceptance_email', 'acceptance_date', 'acceptance_ip', 'signature'] as $text) {
                    $table->text($text)->nullable();
                }
            });
        }
        $schema->create('tblitemable', function (Blueprint $table): void {
            $table->increments('id');
            $table->integer('rel_id');
            $table->string('rel_type');
            $table->text('description');
            $table->text('long_description')->nullable();
            $table->decimal('qty', 15, 4);
            $table->decimal('rate', 15, 2);
            $table->string('unit')->nullable();
            $table->integer('item_order')->default(1);
            $table->integer('is_optional')->default(0);
            $table->integer('is_selected')->default(1);
        });
        $this->account = CustomerAccount::factory()->create();
        $this->agent = User::factory()->create();
        $this->remember('staff', 5, 'users', $this->agent->id);
    }

    private function remember(string $source, int $id, string $target, int $newId): void
    {
        DB::table('legacy_records')->insert(['source' => $source, 'source_id' => $id, 'target' => $target, 'target_id' => $newId, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function imported(string $kind, int $legacyId, array $items, array $values = []): SalesDocument
    {
        $document = new SalesDocument;
        $document->forceFill($values + ['kind' => $kind, 'created_by' => $this->agent->id, 'customer_account_id' => $this->account->id, 'title' => 'Roof', 'status' => 'published', 'items' => $items,
            'issue_date' => '2025-03-01', 'subtotal_cents' => 90000, 'total_cents' => 90000, 'revision' => 1])->save();
        $this->remember($kind.'s', $legacyId, 'sales_documents', $document->id);

        return $document;
    }

    public function test_it_fills_in_only_what_is_empty_and_a_repeat_changes_nothing(): void
    {
        $long = 'Architectural shingles &amp; felt<br />'."\r\n".str_repeat('Tear off included. ', 20);
        $legacy = DB::connection('legacy');
        $legacy->table('tblitemable')->insert([
            ['rel_id' => 10, 'rel_type' => 'estimate', 'description' => 'Shingles', 'long_description' => $long, 'qty' => 20, 'rate' => 45, 'unit' => 'sq', 'item_order' => 1, 'is_optional' => 0, 'is_selected' => 1],
            ['rel_id' => 10, 'rel_type' => 'estimate', 'description' => 'Gutter guards', 'long_description' => null, 'qty' => 1.3333, 'rate' => 300, 'unit' => '', 'item_order' => 2, 'is_optional' => 1, 'is_selected' => 0],
            ['rel_id' => 11, 'rel_type' => 'estimate', 'description' => 'Old words', 'long_description' => 'More', 'qty' => 1, 'rate' => 900, 'unit' => 'ea', 'item_order' => 1, 'is_optional' => 0, 'is_selected' => 1],
            ['rel_id' => 30, 'rel_type' => 'invoice', 'description' => 'Deck', 'long_description' => 'Cedar', 'qty' => 1, 'rate' => 900, 'unit' => null, 'item_order' => 1, 'is_optional' => 0, 'is_selected' => 1],
        ]);
        $project = Project::factory()->create(['customer_account_id' => $this->account->id]);
        $this->remember('projects', 7, 'projects', $project->id);
        $this->remember('projects', 8, 'projects', Project::factory()->create()->id);

        $joined = Str::limit("Shingles — Architectural shingles & felt\n\r\n".trim(str_repeat('Tear off included. ', 20)), 200, '…');
        $signed = $this->imported('estimate', 10, [
            ['description' => $joined, 'quantity' => 20, 'unit_cents' => 4500, 'taxes' => [['name' => 'County', 'rate_milli' => 1000]]],
            ['description' => 'Gutter guards (1.3333 × 300.00)', 'quantity' => 1, 'unit_cents' => 39999],
        ]);
        $edited = $this->imported('estimate', 11, [['description' => 'Rewritten here', 'quantity' => 1, 'unit_cents' => 90000]], ['terms' => 'Our terms', 'answer' => 'declined']);
        $invoice = $this->imported('invoice', 30, [['description' => 'Deck — Cedar', 'quantity' => 1, 'unit_cents' => 90000]]);
        $legacy->table('tblestimates')->insert([
            ['id' => 10, 'status' => 4, 'project_id' => 7, 'sale_agent' => 5, 'reference_no' => 'PO 77', 'adminnote' => 'Call first', 'terms' => "Valid 30 days.<br />\r\nPaid on completion.", 'include_shipping' => 1,
                'billing_street' => '12 Main St', 'billing_city' => 'Tampa', 'billing_state' => 'FL', 'billing_zip' => '33602', 'shipping_street' => '9 Oak Ave',
                'acceptance_firstname' => 'Dana', 'acceptance_lastname' => 'Morgan', 'acceptance_email' => 'dana@example.test', 'acceptance_date' => '2025-03-04 10:00:00', 'acceptance_ip' => '203.0.113.9', 'signature' => 'signature.png'],
            ['id' => 99, 'status' => 4, 'project_id' => 7] + array_fill_keys(['sale_agent', 'reference_no', 'adminnote', 'terms', 'include_shipping', 'billing_street', 'billing_city', 'billing_state', 'billing_zip', 'shipping_street', 'acceptance_firstname', 'acceptance_lastname', 'acceptance_email', 'acceptance_date', 'acceptance_ip', 'signature'], null),
        ]);
        $legacy->table('tblestimates')->insert(['id' => 11, 'status' => 4, 'project_id' => 8, 'terms' => 'Old terms', 'shipping_street' => 'Not shown', 'include_shipping' => 0]);
        $legacy->table('tblinvoices')->insert(['id' => 30, 'status' => 1, 'cancel_overdue_reminders' => 1]);
        $uploads = sys_get_temp_dir().'/legacy-'.Str::random(8);
        File::ensureDirectoryExists("{$uploads}/estimates/10");
        File::put("{$uploads}/estimates/10/signature.png", base64_decode(self::PNG));

        $this->artisan('crm:complete-legacy-sales', ['--uploads' => $uploads, '--dry-run' => true])->assertSuccessful();
        $this->assertNull($signed->refresh()->terms);

        $updated = $signed->updated_at;
        $this->artisan('crm:complete-legacy-sales', ['--uploads' => $uploads])
            ->expectsOutputToContain('its old project belongs to another customer now')
            ->expectsOutputToContain('the old CRM sent no overdue reminders for it')->assertSuccessful();
        $signed->refresh();
        $this->assertSame([$project->id, $this->agent->id, 'PO 77', 'Call first', "Valid 30 days.\nPaid on completion.", "12 Main St\nTampa, FL 33602", '9 Oak Ave'],
            [$signed->project_id, $signed->sale_agent_id, $signed->reference, $signed->admin_note, $signed->terms, $signed->billing_address, $signed->shipping_address]);
        $this->assertSame(['accepted', 'Dana Morgan', 'dana@example.test', '203.0.113.9', '2025-03-04 15:00:00', 'data:image/png;base64,'.self::PNG],
            [$signed->answer, $signed->signer_name, $signed->signer_email, $signed->signer_ip, $signed->answered_at->toDateTimeString(), $signed->signature]);
        $this->assertSame(['Shingles', 'sq', 4500, 'County'], [$signed->items[0]['description'], $signed->items[0]['unit'], $signed->items[0]['unit_cents'], $signed->items[0]['taxes'][0]['name']]);
        $this->assertStringStartsWith("Architectural shingles & felt\nTear off included.", $signed->items[0]['details']);
        $this->assertGreaterThan(300, strlen($signed->items[0]['details']));
        // MySQL keeps JSON keys in an order of its own, so only the values are compared.
        $line = $signed->items[1];
        ksort($line);
        $this->assertSame(['description' => 'Gutter guards (1.3333 × 300.00)', 'optional' => true, 'quantity' => 1, 'selected' => false, 'unit_cents' => 39999], $line);
        $this->assertSame([90000, 1], [$signed->total_cents, $signed->revision]);
        $this->assertEquals($updated, $signed->updated_at);

        $edited->refresh();
        $this->assertSame(['Our terms', 'declined', null, null, 'Rewritten here'], [$edited->terms, $edited->answer, $edited->project_id, $edited->shipping_address, $edited->items[0]['description']]);
        $this->assertSame(['Deck', 'Cedar'], [$invoice->refresh()->items[0]['description'], $invoice->items[0]['details']]);
        $this->assertFalse($invoice->reminders_paused);

        $signed->forceFill(['reference' => 'PO 78'])->save();
        $before = SalesDocument::orderBy('id')->get()->toArray();
        $this->artisan('crm:complete-legacy-sales', ['--uploads' => $uploads])->assertSuccessful();
        $this->assertEquals($before, SalesDocument::orderBy('id')->get()->toArray());
        File::deleteDirectory($uploads);
    }

    public function test_it_refuses_this_applications_own_database_and_a_missing_folder(): void
    {
        $this->artisan('crm:complete-legacy-sales', ['--connection' => config('database.default')])->assertFailed();
        $this->artisan('crm:complete-legacy-sales', ['--uploads' => '/no/such/folder'])->assertFailed();
    }
}
