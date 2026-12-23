<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\AgreementComment;
use App\Models\AgreementTemplate;
use App\Models\CompanyProfile;
use App\Models\CustomerAccount;
use App\Models\CustomField;
use App\Models\User;
use App\Support\AgreementMerge;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Contract templates, merge fields filled in on send and on signing, and clearing a signature. */
class AgreementTemplateTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function staff(array $permissions): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'permissions' => $permissions]);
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

    public function test_sales_managers_add_change_and_delete_templates_and_viewers_only_read(): void
    {
        $manager = $this->staff([Permissions::SALES_MANAGE]);
        $this->as($manager);
        $this->postJson('/api/v1/agreement-templates', ['kind' => 'contract', 'name' => '', 'content' => ''])->assertUnprocessable()->assertJsonValidationErrors(['name', 'content']);
        $this->postJson('/api/v1/agreement-templates', ['kind' => 'lease', 'name' => 'X', 'content' => 'Y'])->assertUnprocessable()->assertJsonValidationErrors('kind');
        $id = $this->postJson('/api/v1/agreement-templates', ['kind' => 'contract', 'name' => ' Roof contract ', 'content' => "Between {companyname}\r\nand {client_company}"])
            ->assertCreated()->assertJsonPath('data.name', 'Roof contract')->assertJsonPath('data.content', "Between {companyname}\nand {client_company}")
            ->assertJsonPath('data.updated_by', $manager->name)->json('data.id');
        $this->postJson('/api/v1/agreement-templates', ['kind' => 'proposal', 'name' => 'Kitchen offer', 'content' => 'We offer cabinets.'])->assertCreated();

        $this->getJson('/api/v1/agreement-templates?kind=contract')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.content', null)->assertJsonPath('can_manage', true);
        $this->getJson('/api/v1/agreement-templates?q=cabinets')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Kitchen offer');
        $this->patchJson("/api/v1/agreement-templates/{$id}", ['name' => 'Roof contract v2', 'content' => 'New text'])->assertOk()->assertJsonPath('data.content', 'New text');

        $viewer = $this->staff([Permissions::SALES_VIEW]);
        $this->as($viewer);
        $this->getJson("/api/v1/agreement-templates/{$id}")->assertOk()->assertJsonPath('data.name', 'Roof contract v2');
        $this->getJson('/api/v1/agreement-templates')->assertOk()->assertJsonPath('can_manage', false);
        $this->postJson('/api/v1/agreement-templates', ['kind' => 'contract', 'name' => 'A', 'content' => 'B'])->assertForbidden();
        $this->patchJson("/api/v1/agreement-templates/{$id}", ['name' => 'A', 'content' => 'B'])->assertForbidden();
        $this->deleteJson("/api/v1/agreement-templates/{$id}", ['confirmation' => 'DELETE'])->assertForbidden();

        $this->as($this->staff([Permissions::PROJECTS_MANAGE]));
        $this->getJson('/api/v1/agreement-templates')->assertForbidden();
        $this->getJson('/api/v1/agreement-templates/fields?kind=contract')->assertForbidden();

        $this->as($manager);
        $this->deleteJson("/api/v1/agreement-templates/{$id}")->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        $this->deleteJson("/api/v1/agreement-templates/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertNull(AgreementTemplate::find($id));
        $this->getJson("/api/v1/agreement-templates/{$id}")->assertNotFound();
    }

    public function test_the_field_list_has_the_built_in_fields_and_safe_custom_fields(): void
    {
        CustomField::create(['record_type' => 'contract', 'name' => 'Down Payment', 'type' => 'text']);
        CustomField::create(['record_type' => 'customer', 'name' => 'EIN', 'type' => 'text']);
        CustomField::create(['record_type' => 'customer', 'name' => 'Card number', 'type' => 'text', 'sensitive' => true]);
        $this->as($this->staff([Permissions::SALES_VIEW]));

        $keys = collect($this->getJson('/api/v1/agreement-templates/fields?kind=contract')->assertOk()->json('data'))->pluck('key');
        $this->assertTrue($keys->contains('client_company'));
        $this->assertTrue($keys->contains('contact_firstname'));
        $this->assertTrue($keys->contains('customer_initials'));
        $this->assertTrue($keys->contains('contract_down_payment'));
        $this->assertTrue($keys->contains('customer_ein'));
        $this->assertFalse($keys->contains('customer_card_number'));
        $this->assertFalse($keys->contains('proposal_open_till'));
        $this->getJson('/api/v1/agreement-templates/fields')->assertUnprocessable()->assertJsonValidationErrors('kind');
    }

    public function test_an_unsigned_copy_shows_a_blank_where_initials_go(): void
    {
        $this->assertSame('Initial here: ______ or ______. {date} stays.', AgreementMerge::initialBlanks('Initial here: {customer_initials} or {initials}. {date} stays.'));
    }

    public function test_fields_are_filled_in_on_send_and_initials_on_signing(): void
    {
        Notification::fake();
        CompanyProfile::current()->forceFill(['id' => CompanyProfile::SINGLETON_ID, 'name' => 'Smart Choice Contractors USA'])->save();
        $account = CustomerAccount::factory()->create(['name' => 'Harbor Homes LLC', 'phone' => '727-555-0100', 'billing_address' => "12 Bay St\nSpring Hill, FL 34610"]);
        User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'name' => 'Hana Mae Harbor', 'email' => 'hana@example.test', 'portal_permissions' => PortalPermissions::keys()]);
        $down = CustomField::create(['record_type' => 'contract', 'name' => 'Down Payment', 'type' => 'text']);
        $this->as($this->staff([Permissions::SALES_MANAGE]));

        $content = "{companyname} and {client_company}\nAttn: {contact_firstname} {contact_lastname} <{contact_email}>, {client_phonenumber}\n"
            ."{client_address}, {client_city}, {client_state} {client_zip}\nValue {contract_contract_value}, down {contract_down_payment}, from {contract_datestart}\n"
            .'Initial here: {customer_initials}. Unknown {not_a_field} stays.';
        $id = $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'Roof', 'content' => $content, 'customer_account_id' => $account->id, 'value_cents' => 1250000, 'starts_on' => '2027-03-01'])
            ->assertCreated()->assertJsonPath('data.content', $content)->json('data.id');
        $down->values()->updateOrCreate(['record_id' => $id], ['value' => '50%']);

        $sent = $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()->json('data.content');
        $this->assertSame("Smart Choice Contractors USA and Harbor Homes LLC\nAttn: Hana Mae Harbor <hana@example.test>, 727-555-0100\n"
            ."12 Bay St, Spring Hill, FL 34610\nValue $12,500.00, down 50%, from 03/01/2027\nInitial here: {customer_initials}. Unknown {not_a_field} stays.", $sent);

        $record = Agreement::findOrFail($id);
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $this->postJson("/api/v1/public/agreements/contract/{$id}/{$record->public_hash}/answer", ['decision' => 'accept', 'name' => 'Hana Harbor', 'signature' => $this->signature(), 'agree' => true])
            ->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->assertStringContainsString('Initial here: HH. Unknown {not_a_field} stays.', (string) $record->fresh()->content);
    }

    public function test_only_administrators_clear_a_signature_and_a_comment_keeps_the_record(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $manager = $this->staff([Permissions::SALES_MANAGE]);
        $agreement = new Agreement;
        $agreement->forceFill([
            'kind' => 'contract', 'customer_account_id' => $account->id, 'created_by' => $manager->id, 'title' => 'Roof', 'content' => 'Terms', 'value_cents' => 100,
            'status' => 'accepted', 'sent_at' => now()->subDay(), 'accepted_at' => now(), 'signer_name' => 'Hana Harbor', 'signer_email' => 'hana@example.test',
            'signer_ip' => '203.0.113.9', 'signature' => $this->signature(), 'public_hash' => str_repeat('a', 32), 'revision' => 3,
        ])->save();

        $this->as($manager);
        $this->postJson("/api/v1/agreements/{$agreement->id}/clear-signature", ['revision' => 3, 'confirmation' => 'DELETE'])->assertForbidden();

        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->as($admin);
        $this->postJson("/api/v1/agreements/{$agreement->id}/clear-signature", ['revision' => 3])->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        $this->postJson("/api/v1/agreements/{$agreement->id}/clear-signature", ['revision' => 2, 'confirmation' => 'DELETE'])->assertConflict();
        $this->postJson("/api/v1/agreements/{$agreement->id}/clear-signature", ['revision' => 3, 'confirmation' => 'DELETE'])->assertOk()
            ->assertJsonPath('data.status', 'draft')->assertJsonPath('data.signer_name', null)->assertJsonPath('data.accepted_at', null)->assertJsonPath('data.revision', 4);
        $fresh = $agreement->fresh();
        $this->assertNull($fresh->signature);
        $this->assertNull($fresh->signer_ip);
        $note = AgreementComment::query()->where('agreement_id', $agreement->id)->sole();
        $this->assertStringContainsString('Hana Harbor (hana@example.test)', $note->body);
        $this->assertStringContainsString('203.0.113.9', $note->body);
        $this->assertSame($admin->id, $note->user_id);

        // A draft can be changed again; clearing twice is refused.
        $this->patchJson("/api/v1/agreements/{$agreement->id}", ['revision' => 4, 'title' => 'Roof v2', 'content' => 'New terms', 'customer_account_id' => $account->id])->assertOk();
        $this->postJson("/api/v1/agreements/{$agreement->id}/clear-signature", ['revision' => 5, 'confirmation' => 'DELETE'])->assertConflict();
    }

    public function test_formatted_text_is_cleaned_fields_are_escaped_and_plain_text_still_works(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create(['name' => 'Bad <b>Co</b> & Sons']);
        $this->as($this->staff([Permissions::SALES_MANAGE]));

        $html = '<h1 style="text-align:center">Agreement</h1><table border="1" style="width:100%"><tr><td style="color:#333;background:url(x)">{client_company}</td></tr></table>'
            .'<img src="https://example.test/logo.png" onerror="alert(1)" width="120"><script>alert(1)</script><iframe src="https://www.youtube.com/embed/x"></iframe><iframe src="https://evil.example/x"></iframe>';
        $data = $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'Roof', 'content' => $html, 'content_format' => 'html', 'customer_account_id' => $account->id])
            ->assertCreated()->assertJsonPath('data.content_format', 'html')->json('data');
        $this->assertStringContainsString('<h2>Agreement</h2>', $data['content']);
        $this->assertStringContainsString('<table border="1" style="width: 100%">', $data['content']);
        $this->assertStringContainsString('<td style="color: #333">{client_company}</td>', $data['content']);
        $this->assertStringContainsString('<img src="https://example.test/logo.png" width="120"', $data['content']);
        // A YouTube or Vimeo player stays (see ContractTeamTest). Scripts, handlers and other sites' frames don't.
        foreach (['<script', 'alert(', 'onerror', 'evil.example', 'url('] as $bad) {
            $this->assertStringNotContainsString($bad, $data['content']);
        }

        $this->assertSame(1, substr_count($data['content'], '<iframe src="https://www.youtube.com/embed/x"'));
        $this->assertSame(1, substr_count($data['content'], '<iframe'));

        $sent = $this->postJson("/api/v1/agreements/{$data['id']}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()->json('data.content');
        $this->assertStringContainsString('<td style="color: #333">Bad &lt;b&gt;Co&lt;/b&gt; &amp; Sons</td>', $sent);

        // Nothing readable left is refused; plain text stays plain.
        $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'X', 'content' => '<script>x</script>', 'content_format' => 'html', 'customer_account_id' => $account->id])
            ->assertUnprocessable()->assertJsonValidationErrors('content');
        $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'X', 'content' => '<b>not html</b>', 'customer_account_id' => $account->id])
            ->assertCreated()->assertJsonPath('data.content_format', 'text')->assertJsonPath('data.content', '<b>not html</b>');
        $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'X', 'content' => str_repeat('a', 60001), 'customer_account_id' => $account->id])
            ->assertUnprocessable()->assertJsonValidationErrors('content');
        $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'X', 'content' => 'x', 'content_format' => 'pdf', 'customer_account_id' => $account->id])
            ->assertUnprocessable()->assertJsonValidationErrors('content_format');

        $template = $this->postJson('/api/v1/agreement-templates', ['kind' => 'contract', 'name' => 'Formatted', 'content' => '<p onclick="x">Hi <u>there</u></p>', 'content_format' => 'html'])
            ->assertCreated()->assertJsonPath('data.content', '<p>Hi <u>there</u></p>')->assertJsonPath('data.content_format', 'html')->json('data.id');
        $this->getJson('/api/v1/agreement-templates')->assertJsonPath('data.0.excerpt', 'Hi there');
        $this->assertSame('html', AgreementTemplate::findOrFail($template)->content_format);
    }

    public function test_sales_managers_upload_images_for_formatted_text(): void
    {
        Storage::fake('local');
        $this->as($this->staff([Permissions::SALES_VIEW]));
        $this->postJson('/api/v1/agreement-templates/images', ['image' => UploadedFile::fake()->image('logo.png', 40, 20)])->assertForbidden();

        $this->as($this->staff([Permissions::SALES_MANAGE]));
        $this->postJson('/api/v1/agreement-templates/images', ['image' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf')])->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->postJson('/api/v1/agreement-templates/images', ['image' => UploadedFile::fake()->createWithContent('fake.png', 'not really an image')])->assertUnprocessable()->assertJsonValidationErrors('image');
        $url = $this->postJson('/api/v1/agreement-templates/images', ['image' => UploadedFile::fake()->image('logo.png', 40, 20)])->assertCreated()->json('data.url');
        $this->assertMatchesRegularExpression('#^/content-images/[A-Za-z0-9]{40}$#', $url);
        $hash = substr($url, strlen('/content-images/'));
        Storage::disk('local')->assertExists('content-images/'.$hash);
        $this->getJson('/api/v1/public/content-images/'.$hash)->assertOk()->assertHeader('Content-Type', 'image/png');

        // The image can go in formatted text.
        $this->postJson('/api/v1/agreement-templates', ['kind' => 'contract', 'name' => 'With logo', 'content' => '<p><img src="'.$url.'" alt="Logo"></p>', 'content_format' => 'html'])
            ->assertCreated()->assertJsonPath('data.content', '<p><img src="'.$url.'" alt="Logo" loading="lazy"></p>');
    }
}
