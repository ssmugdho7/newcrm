<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\ContentImage;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\AgreementPdf;
use App\Support\PdfLayout;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use App\Support\SalesPdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class PdfLayoutTest extends TestCase
{
    use RefreshDatabase;

    private const LAYOUT = [
        'paper' => 'a4', 'orientation' => 'landscape', 'font_size' => 'large', 'heading_color' => '#F2C94C',
        'show_status' => false, 'page_numbers' => true, 'footer' => "Licensed & insured <b>CGC123</b>\nThank you", 'signing_record' => 'bottom',
    ];

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function signature(): string
    {
        $image = imagecreatetruecolor(300, 100);
        imagefill($image, 0, 0, imagecolorallocate($image, 255, 255, 255));
        imageline($image, 10, 80, 290, 20, imagecolorallocate($image, 0, 0, 0));
        ob_start();
        imagepng($image);

        return 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
    }

    public function test_administrators_choose_the_pdf_layout_and_sales_staff_only_see_it(): void
    {
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $this->as($sales);
        $this->getJson('/api/v1/sales/settings')->assertOk()->assertJsonPath('data.pdf_layout', PdfLayout::DEFAULTS);
        $this->putJson('/api/v1/sales/settings/pdf-layout', self::LAYOUT)->assertForbidden();

        $this->as(User::factory()->create(['role' => UserRole::Admin]));
        $this->putJson('/api/v1/sales/settings/pdf-layout', [...self::LAYOUT, 'paper' => 'tabloid', 'heading_color' => 'red', 'footer' => str_repeat('x', 301)])
            ->assertUnprocessable()->assertJsonValidationErrors(['paper', 'heading_color', 'footer']);
        $this->putJson('/api/v1/sales/settings/pdf-layout', self::LAYOUT)->assertOk()
            ->assertJsonPath('data.pdf_layout.paper', 'a4')
            ->assertJsonPath('data.pdf_layout.heading_color', '#f2c94c')
            ->assertJsonPath('data.pdf_layout.show_status', false)
            ->assertJsonPath('data.pdf_layout.footer', "Licensed & insured <b>CGC123</b>\nThank you");
        // Saving the layout leaves the company details alone, and the other way round.
        $this->post('/api/v1/sales/settings/company', ['name' => 'Smart Choice Roofing', 'address' => null, 'phone' => null, 'email' => null, 'website' => null, 'tax_id' => null])->assertOk()
            ->assertJsonPath('data.pdf_layout.signing_record', 'bottom')->assertJsonPath('data.company.name', 'Smart Choice Roofing');

        $this->putJson('/api/v1/sales/settings/pdf-layout', [...self::LAYOUT, 'heading_color' => null, 'footer' => null])->assertOk()
            ->assertJsonPath('data.pdf_layout.heading_color', '')->assertJsonPath('data.pdf_layout.footer', '');
    }

    public function test_sales_pdfs_follow_the_layout(): void
    {
        $this->as(User::factory()->create(['role' => UserRole::Admin]));
        $account = CustomerAccount::factory()->create();
        $id = $this->postJson('/api/v1/sales/documents', [
            'title' => 'Gutters', 'customer_account_id' => $account->id, 'kind' => 'invoice', 'issue_date' => '2026-12-01', 'due_date' => '2026-12-31',
            'items' => [['description' => 'Seamless gutter', 'quantity' => 40, 'unit_cents' => 900]],
        ])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $invoice = SalesDocument::query()->findOrFail($id);

        $html = SalesPdf::html($invoice);
        $this->assertStringContainsString('font-size: 10.5px', $html);
        $this->assertStringContainsString('<tr><th>Status</th><td>Unpaid</td></tr>', $html);
        $this->assertStringNotContainsString('pdf-footer">', $html);
        // US Letter, portrait.
        $this->assertStringContainsString('/MediaBox [0.000 0.000 612.000 792.000]', $this->get("/api/v1/sales/documents/{$id}/pdf")->assertOk()->getContent());

        PdfLayout::store(self::LAYOUT);
        $html = SalesPdf::html($invoice);
        $this->assertStringContainsString('font-size: 12px', $html);
        $this->assertStringContainsString('background: #f2c94c; color: #16243a', $html);
        $this->assertStringNotContainsString('<th>Status</th>', $html);
        $this->assertStringContainsString('<div class="pdf-footer">Licensed &amp; insured &lt;b&gt;CGC123&lt;/b&gt;<br />'."\nThank you</div>", $html);
        // A4, landscape.
        $this->assertStringContainsString('/MediaBox [0.000 0.000 841.890 595.280]', $this->get("/api/v1/sales/documents/{$id}/pdf")->assertOk()->getContent());
    }

    public function test_staff_the_customer_and_the_link_download_a_contract_or_proposal_pdf(): void
    {
        $account = CustomerAccount::factory()->create(['name' => 'Harbor & Sons', 'billing_address' => "1 Main St\nTampa, FL"]);
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::CONTRACTS]]);
        $siteOnly = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::PROJECTS]]);
        $outsider = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id, 'portal_permissions' => PortalPermissions::keys()]);
        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        $id = $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'Roof <work>', 'content' => "Scope <script>x</script>\n\nTerms", 'customer_account_id' => $account->id, 'value_cents' => 1250000])
            ->assertCreated()->json('data.id');
        $record = Agreement::query()->findOrFail($id);

        // Staff with see-only sales rights download drafts, stamped DRAFT; others can't.
        $this->as($staff);
        $response = $this->get("/api/v1/agreements/{$id}/pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('Content-Disposition', 'attachment; filename="'.AgreementPdf::filename($record).'"');
        $this->assertStringStartsWith('%PDF-', $response->getContent());
        $this->as(User::factory()->create(['role' => UserRole::Staff]));
        $this->getJson("/api/v1/agreements/{$id}/pdf")->assertForbidden();
        $this->as($client);
        $this->getJson("/api/v1/portal/agreements/{$id}/pdf")->assertNotFound();
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $this->get("/api/v1/public/agreements/contract/{$id}/{$record->public_hash}/pdf")->assertNotFound();

        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk();

        $this->as($client);
        $this->assertStringStartsWith('%PDF-', $this->get("/api/v1/portal/agreements/{$id}/pdf")->assertOk()->getContent());
        $this->as($siteOnly);
        $this->getJson("/api/v1/portal/agreements/{$id}/pdf")->assertForbidden();
        $this->as($outsider);
        $this->getJson("/api/v1/portal/agreements/{$id}/pdf")->assertNotFound();

        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $this->get("/api/v1/public/agreements/contract/{$id}/{$record->public_hash}/pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->get("/api/v1/public/agreements/contract/{$id}/wronghashwronghash/pdf")->assertNotFound();
        $this->get("/api/v1/public/agreements/proposal/{$id}/{$record->public_hash}/pdf")->assertNotFound();

        $html = AgreementPdf::html($record->fresh(), false);
        $this->assertStringContainsString('Harbor &amp; Sons', $html);
        $this->assertStringContainsString('<h1 class="title">Roof &lt;work&gt;</h1>', $html);
        $this->assertStringContainsString('<p>Scope &lt;script&gt;x&lt;/script&gt;</p><p>Terms</p>', $html);
        $this->assertStringContainsString('<tr><th>Contract value</th><td>$12,500.00</td></tr>', $html);
        $this->assertStringContainsString('<tr><th>Status</th><td>Awaiting signature</td></tr>', $html);
    }

    public function test_the_signing_record_prints_where_the_layout_says_and_only_staff_see_email_and_ip(): void
    {
        $account = CustomerAccount::factory()->create();
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        $id = $this->postJson('/api/v1/agreements', ['kind' => 'proposal', 'title' => 'Siding', 'content' => 'Body', 'customer_account_id' => $account->id])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk();
        $record = Agreement::query()->findOrFail($id);
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $this->postJson("/api/v1/public/agreements/proposal/{$id}/{$record->public_hash}/answer", ['decision' => 'accept', 'name' => 'Hana Harbor', 'email' => 'hana@example.test', 'signature' => $this->signature(), 'agree' => true])->assertOk();
        $record->refresh();

        $staff = AgreementPdf::html($record, true);
        $this->assertStringContainsString('Signed by <strong>Hana Harbor</strong> (hana@example.test)', $staff);
        $this->assertStringContainsString('From IP address', $staff);
        $this->assertStringContainsString('<img class="signature" src="data:image/png;base64,', $staff);
        $this->assertLessThan(strpos($staff, '<h1 class="title">'), strpos($staff, '<div class="signed">'));

        PdfLayout::store(self::LAYOUT);
        $customer = AgreementPdf::html($record, false);
        $this->assertStringContainsString('Signed by <strong>Hana Harbor</strong></p>', $customer);
        $this->assertStringNotContainsString('hana@example.test', $customer);
        $this->assertStringNotContainsString('IP address', $customer);
        $this->assertStringNotContainsString('<th>Status</th>', $customer);
        $this->assertGreaterThan(strpos($customer, '<h1 class="title">'), strpos($customer, '<div class="signed">'));
        $this->assertStringStartsWith('%PDF-', AgreementPdf::render($record, false));
    }

    public function test_formatted_text_embeds_crm_images_and_leaves_out_images_on_other_sites(): void
    {
        Storage::fake('local');
        $png = base64_decode(substr($this->signature(), 22));
        $hash = Str::random(40);
        Storage::disk('local')->put('content-images/'.$hash, $png);
        ContentImage::query()->forceCreate(['hash' => $hash, 'mime' => 'image/png', 'size' => strlen($png), 'created_at' => now()]);
        $account = CustomerAccount::factory()->create();
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        $id = $this->postJson('/api/v1/agreements', [
            'kind' => 'contract', 'title' => 'Deck', 'customer_account_id' => $account->id, 'content_format' => 'html',
            'content' => '<h2>Scope</h2><p><img src="/content-images/'.$hash.'" alt="Plan"> <img src="https://old.example.test/logo.png" alt="Old logo"></p><p style="text-align: center">Terms</p>',
        ])->assertCreated()->json('data.id');

        $html = AgreementPdf::html(Agreement::query()->findOrFail($id), true);
        $this->assertStringContainsString('<img src="data:image/png;base64,', $html);
        $this->assertStringContainsString('[Old logo]', $html);
        $this->assertStringNotContainsString('old.example.test', $html);
        $this->assertStringContainsString('<p style="text-align: center">Terms</p>', $html);
        $this->assertStringContainsString('<div class="stamp">DRAFT</div>', $html);
        $this->assertStringStartsWith('%PDF-', $this->get("/api/v1/agreements/{$id}/pdf")->assertOk()->getContent());
    }
}
