<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use App\Support\SalesPdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SalesPdfTest extends TestCase
{
    use RefreshDatabase;

    private function invoice(CustomerAccount $account, string $status = 'published'): SalesDocument
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Sanctum::actingAs($admin);
        $id = $this->postJson('/api/v1/sales/documents', [
            'title' => 'Fence <script>alert(1)</script>', 'customer_account_id' => $account->id, 'kind' => 'invoice', 'issue_date' => '2026-12-01', 'due_date' => '2026-12-31',
            'notes' => "Pay by check\nThanks!", 'items' => [['description' => 'Cedar posts', 'quantity' => 2.5, 'unit_cents' => 1999, 'taxes' => [['name' => 'State', 'rate_milli' => 6250]]]],
        ])->assertCreated()->json('data.id');
        if ($status === 'published') {
            $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        }

        return SalesDocument::query()->findOrFail($id);
    }

    public function test_staff_the_customer_and_the_link_download_the_same_pdf_and_nobody_else_can(): void
    {
        $account = CustomerAccount::factory()->create(['billing_address' => "1 Main St\nTampa, FL"]);
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $outsider = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $invoice = $this->invoice($account);

        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        Sanctum::actingAs($staff);
        $response = $this->get("/api/v1/sales/documents/{$invoice->id}/pdf")->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('Content-Disposition', 'attachment; filename="'.SalesPdf::filename($invoice).'"');
        $this->assertStringStartsWith('%PDF-', $response->getContent());
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        $this->getJson("/api/v1/sales/documents/{$invoice->id}/pdf")->assertForbidden();

        Sanctum::actingAs($client);
        $this->assertStringStartsWith('%PDF-', $this->get("/api/v1/portal/documents/{$invoice->id}/pdf")->assertOk()->getContent());
        Sanctum::actingAs($outsider);
        $this->getJson("/api/v1/portal/documents/{$invoice->id}/pdf")->assertNotFound();

        $this->app['auth']->forgetGuards();
        $hash = $invoice->public_hash;
        $this->withHeaders([])->get("/api/v1/public/documents/invoice/{$invoice->id}/{$hash}/pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->get("/api/v1/public/documents/invoice/{$invoice->id}/wronghash123/pdf")->assertNotFound();
        $this->get("/api/v1/public/documents/estimate/{$invoice->id}/{$hash}/pdf")->assertNotFound();
    }

    public function test_drafts_have_no_public_pdf_and_customers_cannot_download_them(): void
    {
        $account = CustomerAccount::factory()->create();
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $draft = $this->invoice($account, 'draft');
        $this->get("/api/v1/sales/documents/{$draft->id}/pdf")->assertOk();

        Sanctum::actingAs($client);
        $this->getJson("/api/v1/portal/documents/{$draft->id}/pdf")->assertNotFound();
        $this->app['auth']->forgetGuards();
        $this->get("/api/v1/public/documents/invoice/{$draft->id}/{$draft->public_hash}/pdf")->assertNotFound();
    }

    public function test_the_layout_escapes_text_and_shows_lines_taxes_and_amount_due(): void
    {
        $account = CustomerAccount::factory()->create(['name' => 'Harbor & Sons', 'billing_address' => "1 Main St\nTampa, FL"]);
        $invoice = $this->invoice($account);
        $html = SalesPdf::html($invoice->fresh(['customerAccount']));

        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringContainsString('Fence &lt;script&gt;', $html);
        $this->assertStringContainsString('Harbor &amp; Sons', $html);
        $this->assertStringContainsString('1 Main St<br />', $html);
        // 2.5 × $19.99 = $49.98; state tax 6.25% = $3.12; total $53.10.
        $this->assertStringContainsString('<td class="r">2.5</td>', $html);
        $this->assertStringContainsString('State (6.25%)', $html);
        $this->assertStringContainsString('$3.12', $html);
        $this->assertStringContainsString('<th>Amount due</th><td>$53.10</td>', $html);
        $this->assertStringContainsString(e($invoice->number()), $html);
    }

    public function test_the_pdf_prints_in_spanish_for_spanish_speaking_customers(): void
    {
        $account = CustomerAccount::factory()->create();
        $ana = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'locale' => 'es']);
        $invoice = $this->invoice($account);
        $this->assertSame('es', CustomerAccount::languageOf($account->id));
        User::factory()->count(2)->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'locale' => 'en']);
        $this->assertSame('en', CustomerAccount::languageOf($account->id));

        $html = SalesPdf::inLocale('es', fn (): string => SalesPdf::html($invoice->fresh()));
        foreach (['Factura', 'Fecha de vencimiento', '31 dic. 2026', 'Facturar a', 'Concepto', 'Saldo pendiente', 'Notas'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
        $this->assertStringContainsString('Due date', SalesPdf::html($invoice->fresh()));
        $this->assertSame('en', app()->getLocale());

        Sanctum::actingAs($ana);
        $this->get("/api/v1/portal/documents/{$invoice->id}/pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        $this->get("/api/v1/sales/documents/{$invoice->id}/pdf?locale=es")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertSame('en', app()->getLocale());
    }
}
