<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Notifications\CustomerDocumentMail;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EmailTemplateTest extends TestCase
{
    use RefreshDatabase;

    private function invoice(array $extra = []): array
    {
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'name' => 'Jordan [Lee](https://evil.example)']);
        $document = new SalesDocument;
        $document->forceFill($extra + [
            'customer_account_id' => $account->id, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id,
            'kind' => 'invoice', 'status' => 'published', 'title' => 'Roof <b>repair</b>', 'revision' => 1, 'due_date' => '2027-01-15',
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 1000]], 'total_cents' => 1000, 'subtotal_cents' => 1000,
        ])->save();

        return [$document, $contact];
    }

    public function test_only_administrators_change_the_wording(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => Permissions::keys()]));
        $this->getJson('/api/v1/email-templates')->assertForbidden();
        $this->putJson('/api/v1/email-templates/invoice.sent', ['subject' => 'x', 'body' => 'x'])->assertForbidden();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()]));
        $this->getJson('/api/v1/email-templates/invoice.sent')->assertForbidden();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->getJson('/api/v1/email-templates')->assertOk()->assertJsonCount(11, 'data')->assertJsonPath('data.0.key', 'invoice.sent')->assertJsonPath('data.0.customized', false);
        $this->getJson('/api/v1/email-templates/nothing.here')->assertNotFound();
        $this->getJson('/api/v1/email-templates/invoice.sent')->assertOk()->assertJsonPath('data.subject', 'Invoice {number} from {company}')
            ->assertJsonPath('data.fields.0.name', 'contact_name');
    }

    public function test_saved_wording_is_used_checked_previewed_and_reset(): void
    {
        [$document, $contact] = $this->invoice();
        $default = (new CustomerDocumentMail($document))->toMail($contact);
        $this->assertSame('Invoice '.$document->number().' from '.config('app.name'), $default->subject);
        $this->assertSame('Hello Jordan [Lee] (https://evil.example),', $default->greeting);
        $this->assertContains('Due January 15, 2027.', $default->introLines);
        $this->assertSame(['You can also sign in to the customer portal at '.rtrim((string) config('crm.frontend_url'), '/').'/sign-in to see all your documents.'], $default->outroLines);

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $url = '/api/v1/email-templates/invoice.sent';
        $this->putJson($url, ['subject' => "Two\nlines", 'body' => 'Hi'])->assertJsonValidationErrors('subject');
        $this->putJson($url, ['subject' => 'Bill', 'body' => 'Hi {customer}'])->assertJsonValidationErrors(['body' => 'This email has no {customer}.']);
        $this->putJson($url, ['subject' => 'Bill {button}', 'body' => 'Hi'])->assertJsonValidationErrors('subject');
        $this->postJson($url.'/preview', ['subject' => 'Your bill {number}', 'body' => "Hi {contact_name}!\n\nPay {balance} by {due_date}.\n\n{button}\n\nThanks"])
            ->assertOk()->assertJsonPath('data.subject', 'Your bill INV-000123')->assertJsonPath('data.greeting', 'Hi Jordan Lee!')
            ->assertJsonPath('data.before', ['Pay $1,175.00 by January 15, 2027.'])->assertJsonPath('data.after', ['Thanks']);
        $this->assertDatabaseCount('email_templates', 0);

        $this->putJson($url, ['subject' => 'Your bill {number}', 'body' => "Hi {contact_name}!\r\n\r\nPay {total} by {due_date}.\n\nThanks\n\n{button}"])
            ->assertOk()->assertJsonPath('data.customized', true);
        $saved = (new CustomerDocumentMail($document))->toMail($contact);
        $this->assertSame('Your bill '.$document->number(), $saved->subject);
        $this->assertSame(['Pay $10.00 by January 15, 2027.', 'Thanks'], $saved->introLines);
        $this->assertSame([], $saved->outroLines);
        $this->assertNotNull($saved->actionUrl);

        // A paragraph whose field has no value is left out.
        $document->forceFill(['due_date' => null])->save();
        $this->assertSame(['Thanks'], (new CustomerDocumentMail($document))->toMail($contact)->introLines);

        $this->deleteJson($url, ['confirmation' => 'delete'])->assertJsonValidationErrors('confirmation');
        $this->deleteJson($url, ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson($url)->assertJsonPath('data.customized', false)->assertJsonPath('data.subject', 'Invoice {number} from {company}');
        $this->assertSame('Invoice '.$document->number().' from '.config('app.name'), (new CustomerDocumentMail($document))->toMail($contact)->subject);
    }

    public function test_html_in_the_wording_and_values_is_escaped_in_the_sent_email(): void
    {
        [$document, $contact] = $this->invoice();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->putJson('/api/v1/email-templates/invoice.sent', ['subject' => 'Invoice {number}', 'body' => "Hello {contact_name},\n\n<script>alert(1)</script> {title}\n\n{button}"])->assertOk();

        $html = (string) (new CustomerDocumentMail($document))->toMail($contact)->render();
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringNotContainsString('<b>repair</b>', $html);
        $this->assertStringContainsString('&lt;script&gt;', $html);
        $this->assertStringNotContainsString('href="https://evil.example"', $html);
    }

    public function test_people_who_chose_spanish_get_spanish_emails_and_administrators_edit_both(): void
    {
        [$document, $contact] = $this->invoice();
        $contact->forceFill(['locale' => 'es', 'name' => 'Ana'])->save();
        $staff = User::factory()->create(['role' => UserRole::Staff, 'locale' => 'es']);
        $this->assertSame(['es', 'es'], [$contact->preferredLocale(), $staff->preferredLocale()]);

        $contact->notify(new CustomerDocumentMail($document));
        $sent = collect(app('mailer')->getSymfonyTransport()->messages())->last()->getOriginalMessage();
        $this->assertSame('Factura '.$document->number().' de '.config('app.name'), $sent->getSubject());
        $html = $sent->getHtmlBody();
        $this->assertStringContainsString('Hola, Ana:', $html);
        $this->assertStringContainsString('Vence el 15 de enero de 2027.', $html);
        $this->assertStringContainsString('Ver factura', $html);
        $this->assertStringContainsString('Saludos,', $html);
        $this->assertSame('en', app()->getLocale());

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->getJson('/api/v1/email-templates')->assertOk()->assertJsonPath('data.0.locales', ['en', 'es']);
        $this->getJson('/api/v1/email-templates/invoice.sent?locale=es')->assertOk()
            ->assertJsonPath('data.locale', 'es')->assertJsonPath('data.subject', 'Factura {number} de {company}')->assertJsonPath('data.customized', false);
        $this->getJson('/api/v1/email-templates/password.invite?locale=es')->assertOk()->assertJsonPath('data.subject', 'Le invitaron a {company}');
        $this->getJson('/api/v1/email-templates/password.invite?locale=fr')->assertUnprocessable()->assertJsonValidationErrors('locale');
        $this->putJson('/api/v1/email-templates/invoice.sent', ['locale' => 'es', 'subject' => 'Su factura {number}', 'body' => "Hola, {contact_name}:\n\nAdjuntamos su factura.\n\n{button}"])
            ->assertOk()->assertJsonPath('data.customized', true);
        // The English wording is untouched.
        $this->getJson('/api/v1/email-templates/invoice.sent')->assertJsonPath('data.customized', false)->assertJsonPath('data.subject', 'Invoice {number} from {company}');
        $this->postJson('/api/v1/email-templates/invoice.sent/preview', ['locale' => 'es', 'subject' => 'Su factura {number}', 'body' => "Hola, {contact_name}:\n\n{button}"])
            ->assertOk()->assertJsonPath('data.subject', 'Su factura INV-000123');
        $contact->notify(new CustomerDocumentMail($document));
        $this->assertSame('Su factura '.$document->number(), collect(app('mailer')->getSymfonyTransport()->messages())->last()->getOriginalMessage()->getSubject());

        $this->deleteJson('/api/v1/email-templates/invoice.sent', ['locale' => 'es', 'confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/email-templates/invoice.sent?locale=es')->assertJsonPath('data.customized', false);
    }
}
