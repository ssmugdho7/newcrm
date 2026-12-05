<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CompanyProfile;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use App\Support\SalesPdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CompanyProfileTest extends TestCase
{
    use RefreshDatabase;

    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

    private function fields(array $extra = []): array
    {
        return [
            'name' => 'Smart Choice Roofing', 'address' => "12 Main St\nAustin, TX 73301", 'phone' => '512-555-0100',
            'email' => 'office@example.test', 'website' => 'smartchoice.example', 'tax_id' => '12-3456789', ...$extra,
        ];
    }

    public function test_administrators_set_the_company_details_and_logo_and_sales_staff_can_read_them(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $logo = UploadedFile::fake()->createWithContent('logo.png', base64_decode(self::PNG));
        $this->post('/api/v1/sales/settings/company', $this->fields(['logo' => $logo]), ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.company.name', 'Smart Choice Roofing')
            ->assertJsonPath('data.company.logo', 'data:image/png;base64,'.self::PNG);

        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        Sanctum::actingAs($staff);
        $this->getJson('/api/v1/sales/settings')->assertOk()->assertJsonPath('data.company.tax_id', '12-3456789');
        $this->postJson('/api/v1/sales/settings/company', $this->fields(['name' => 'Hijacked']))->assertForbidden();
        $this->assertSame('Smart Choice Roofing', CompanyProfile::current()->name);
        $this->assertSame([CompanyProfile::SINGLETON_ID], CompanyProfile::query()->pluck('id')->all(), 'the single row is id 1');

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]));
        $this->getJson('/api/v1/sales/settings')->assertForbidden();
        $this->postJson('/api/v1/sales/settings/company', $this->fields())->assertForbidden();
    }

    public function test_saving_without_a_file_keeps_the_logo_and_remove_logo_clears_it(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $logo = UploadedFile::fake()->createWithContent('logo.png', base64_decode(self::PNG));
        $this->post('/api/v1/sales/settings/company', $this->fields(['logo' => $logo]), ['Accept' => 'application/json'])->assertOk();

        $this->postJson('/api/v1/sales/settings/company', $this->fields(['phone' => '', 'website' => null]))->assertOk()
            ->assertJsonPath('data.company.phone', null)
            ->assertJsonPath('data.company.logo', 'data:image/png;base64,'.self::PNG);
        $this->postJson('/api/v1/sales/settings/company', $this->fields(['remove_logo' => true]))->assertOk()->assertJsonPath('data.company.logo', null);
    }

    public function test_it_rejects_bad_logos_and_details(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->post('/api/v1/sales/settings/company', $this->fields(['logo' => UploadedFile::fake()->createWithContent('logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')]), ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('logo');
        $this->post('/api/v1/sales/settings/company', $this->fields(['logo' => UploadedFile::fake()->image('big.png')->size(400)]), ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('logo');
        $this->postJson('/api/v1/sales/settings/company', $this->fields(['email' => 'not-an-email', 'website' => 'javascript:alert(1)']))
            ->assertUnprocessable()->assertJsonValidationErrors(['email', 'website']);
        $this->assertNull(CompanyProfile::query()->find(CompanyProfile::SINGLETON_ID));
        $this->assertSame(0, CompanyProfile::query()->count());
    }

    public function test_the_pdf_prints_the_company_details_escaped_and_falls_back_to_the_brand_name(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Sanctum::actingAs($admin);
        $account = CustomerAccount::factory()->create();
        $id = $this->postJson('/api/v1/sales/documents', [
            'title' => 'Roof', 'customer_account_id' => $account->id, 'kind' => 'invoice',
            'items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => 1000]],
        ])->assertCreated()->json('data.id');
        $document = SalesDocument::query()->findOrFail($id);

        $this->assertStringContainsString('class="brand">Smart Choice<', SalesPdf::html($document));

        $logo = UploadedFile::fake()->createWithContent('logo.png', base64_decode(self::PNG));
        $this->post('/api/v1/sales/settings/company', $this->fields(['name' => 'Roofs & <b>Co</b>', 'logo' => $logo]), ['Accept' => 'application/json'])->assertOk();
        $html = SalesPdf::html($document->fresh());
        $this->assertStringContainsString('Roofs &amp; &lt;b&gt;Co&lt;/b&gt;', $html);
        $this->assertStringNotContainsString('<b>Co</b>', $html);
        $this->assertStringContainsString('12 Main St<br />', $html);
        $this->assertStringContainsString('512-555-0100 · office@example.test', $html);
        $this->assertStringContainsString('Tax ID 12-3456789', $html);
        $this->assertStringContainsString('src="data:image/png;base64,', $html);
        $this->assertStringStartsWith('%PDF-', $this->get("/api/v1/sales/documents/{$id}/pdf")->assertOk()->getContent());
    }
}
