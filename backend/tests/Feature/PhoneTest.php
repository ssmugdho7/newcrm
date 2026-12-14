<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\CallLog;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\PhoneOptOut;
use App\Models\SalesDocument;
use App\Models\TextMessage;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Phone\PhoneNumber;
use App\Support\Phone\PhoneSettings;
use App\Support\Phone\Texts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PhoneTest extends TestCase
{
    use RefreshDatabase;

    private const BASE = 'https://api.example.test/api/v1/public/webhooks/twilio';

    private function configure(): void
    {
        config(['services.twilio' => [
            'account_sid' => 'AC00000000000000000000000000000000', 'auth_token' => 'test-auth-token', 'from' => '(555) 010-0000',
            'webhook_base' => self::BASE, 'api_base' => 'https://twilio.test',
        ]]);
    }

    private function phoneUser(): User
    {
        $user = User::factory()->create(['role' => UserRole::Staff]);
        $user->forceFill(['permissions' => [Permissions::PHONE_USE]])->save();

        return $user;
    }

    /** Posts to a Twilio webhook the way Twilio signs it. */
    private function twilio(string $path, array $fields, array $query = [], bool $signed = true)
    {
        $url = self::BASE.'/'.$path.($query ? '?'.http_build_query($query) : '');
        ksort($fields);
        $data = $url;
        foreach ($fields as $name => $value) {
            $data .= $name.$value;
        }
        $signature = $signed ? base64_encode(hash_hmac('sha1', $data, 'test-auth-token', true)) : 'forged';

        return $this->withHeaders(['X-Twilio-Signature' => $signature])
            ->post('/api/v1/public/webhooks/twilio/'.$path.($query ? '?'.http_build_query($query) : ''), $fields);
    }

    public function test_numbers_are_normalized_and_matched_to_customers_and_leads(): void
    {
        $this->assertSame('+15551234567', PhoneNumber::normalize('(555) 123-4567'));
        $this->assertSame('+15551234567', PhoneNumber::normalize('1-555-123-4567 ext. 12'));
        $this->assertSame('+442079460958', PhoneNumber::normalize('+44 20 7946 0958'));
        $this->assertNull(PhoneNumber::normalize('12345'));
        $this->assertSame('(555) 123-4567', PhoneNumber::display('+15551234567'));

        $account = CustomerAccount::factory()->create(['phone' => '555.222.3333']);
        User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'contact_phone' => '(555) 444-5555']);
        $lead = Lead::factory()->create(['phone' => '555-666-7777']);
        $this->assertSame(['type' => 'customer', 'id' => $account->id], PhoneNumber::owner('+15552223333'));
        $this->assertSame(['type' => 'customer', 'id' => $account->id], PhoneNumber::owner('+15554445555'));
        $this->assertSame(['type' => 'lead', 'id' => $lead->id], PhoneNumber::owner('+15556667777'));
        $this->assertNull(PhoneNumber::owner('+15559990000'));
    }

    public function test_texting_and_calling_stay_off_until_twilio_is_set_up(): void
    {
        Http::fake();
        Sanctum::actingAs($this->phoneUser());
        $this->getJson('/api/v1/phone/overview')->assertOk()->assertJsonPath('data.enabled', false)->assertJsonPath('data.can_use', true);
        $this->postJson('/api/v1/phone/texts', ['phone' => '5551234567', 'body' => 'Hi'])->assertStatus(409);
        $this->postJson('/api/v1/phone/calls', ['phone' => '5551234567'])->assertStatus(409);
        $this->post('/api/v1/public/webhooks/twilio/sms', ['From' => '+15551234567', 'Body' => 'Hi', 'MessageSid' => 'SM1'])->assertForbidden();
        $this->assertNull(Texts::automatic('invoice_sent', '5551234567', []));
        Http::assertNothingSent();
    }

    public function test_staff_with_the_phone_grant_text_a_lead_and_others_cannot(): void
    {
        $this->configure();
        Http::fake(['twilio.test/*' => Http::response(['sid' => 'SM'.str_repeat('a', 32), 'status' => 'queued'], 201)]);
        $user = $this->phoneUser();
        $lead = Lead::factory()->create(['phone' => '(555) 123-4567', 'created_by' => $user->id]);

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        $this->postJson('/api/v1/phone/texts', ['phone' => '5551234567', 'body' => 'Hello'])->assertForbidden();
        $this->getJson('/api/v1/phone/conversations')->assertForbidden();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]));
        $this->postJson('/api/v1/phone/texts', ['phone' => '5551234567', 'body' => 'Hello'])->assertForbidden();

        Sanctum::actingAs($user);
        $this->postJson('/api/v1/phone/texts', ['phone' => 'not a number', 'body' => 'Hello'])->assertUnprocessable()->assertJsonValidationErrors('phone');
        $this->postJson('/api/v1/phone/texts', ['phone' => '555 123 4567', 'body' => 'Your estimate is ready.'])
            ->assertCreated()->assertJsonPath('data.status', 'queued')->assertJsonPath('data.by.id', $user->id);
        Http::assertSent(fn (HttpRequest $request) => $request->url() === 'https://twilio.test/2010-04-01/Accounts/AC00000000000000000000000000000000/Messages.json'
            && $request['To'] === '+15551234567' && $request['From'] === '+15550100000' && $request['Body'] === 'Your estimate is ready.'
            && $request['StatusCallback'] === self::BASE.'/sms/status');
        $text = TextMessage::sole();
        $this->assertSame(['lead', $lead->id], [$text->subject_type, $text->subject_id]);

        // The lead page shows the text to anyone who can open the lead.
        $this->getJson("/api/v1/phone/texts?subject_type=lead&subject_id={$lead->id}")->assertOk()->assertJsonCount(1, 'data');

        // Twilio reports delivery, then a failure on another text.
        $this->twilio('sms/status', ['MessageSid' => $text->provider_sid, 'MessageStatus' => 'delivered'])->assertNoContent();
        $this->assertSame('delivered', $text->fresh()->status);
        $this->twilio('sms/status', ['MessageSid' => $text->provider_sid, 'MessageStatus' => 'undelivered', 'ErrorCode' => '30003'])->assertNoContent();
        $this->assertStringContainsString('30003', (string) $text->fresh()->error);
    }

    public function test_an_incoming_text_lands_in_the_inbox_and_stop_blocks_further_texts(): void
    {
        $this->configure();
        Http::fake();
        $account = CustomerAccount::factory()->create();
        User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'contact_phone' => '555-222-3333']);
        $user = $this->phoneUser();
        $bystander = User::factory()->create(['role' => UserRole::Staff]);

        $this->twilio('sms', ['From' => '+15552223333', 'Body' => 'Can you come Tuesday?', 'MessageSid' => 'SM1'], signed: false)->assertForbidden();
        $this->twilio('sms', ['From' => '+15552223333', 'Body' => 'Can you come Tuesday?', 'MessageSid' => 'SM1', 'NumMedia' => '0'])
            ->assertOk()->assertHeader('Content-Type', 'text/xml; charset=utf-8');
        // Twilio retries are ignored.
        $this->twilio('sms', ['From' => '+15552223333', 'Body' => 'Can you come Tuesday?', 'MessageSid' => 'SM1', 'NumMedia' => '0'])->assertOk();
        $text = TextMessage::sole();
        $this->assertSame(['inbound', 'customer', $account->id, null], [$text->direction, $text->subject_type, $text->subject_id, $text->read_at]);
        $this->assertSame(1, CrmNotification::query()->where('user_id', $user->id)->where('kind', 'text')->count());
        $this->assertSame(0, CrmNotification::query()->where('user_id', $bystander->id)->count());

        Sanctum::actingAs($user);
        $this->getJson('/api/v1/phone/overview')->assertJsonPath('data.unread', 1);
        $this->getJson('/api/v1/phone/conversations')->assertOk()->assertJsonPath('data.0.phone', '+15552223333')
            ->assertJsonPath('data.0.unread', 1)->assertJsonPath('data.0.subject.id', $account->id);
        $this->postJson('/api/v1/phone/texts/read', ['phone' => '+15552223333'])->assertOk()->assertJsonPath('data.marked', 1);
        $this->getJson('/api/v1/phone/conversations?unread=1')->assertOk()->assertJsonCount(0, 'data');

        $this->twilio('sms', ['From' => '+15552223333', 'Body' => 'STOP', 'MessageSid' => 'SM2', 'NumMedia' => '0'])->assertOk();
        $this->assertTrue(PhoneOptOut::blocks('+15552223333'));
        $this->getJson('/api/v1/phone/texts?phone=%2B15552223333')->assertOk()->assertJsonPath('meta.opted_out', true);
        $this->postJson('/api/v1/phone/texts', ['phone' => '5552223333', 'body' => 'Still there?'])->assertCreated()->assertJsonPath('data.status', 'failed');
        Http::assertNothingSent();
        $this->twilio('sms', ['From' => '+15552223333', 'Body' => 'START', 'MessageSid' => 'SM3', 'NumMedia' => '0'])->assertOk();
        $this->assertFalse(PhoneOptOut::blocks('+15552223333'));
    }

    public function test_an_incoming_call_rings_the_chosen_staff_then_takes_a_voicemail(): void
    {
        $this->configure();
        $ringer = User::factory()->create(['role' => UserRole::Staff, 'call_phone' => '+15557770000']);
        $noPhone = User::factory()->create(['role' => UserRole::Staff]);
        $user = $this->phoneUser();
        $lead = Lead::factory()->create(['phone' => '555 888 9999']);
        PhoneSettings::write([...PhoneSettings::read(), 'ring_user_ids' => [$ringer->id, $noPhone->id], 'greeting' => 'Thanks for calling Smart & Co.'], null);

        $response = $this->twilio('voice/incoming', ['CallSid' => 'CA1', 'From' => '+15558889999', 'To' => '+15550100000'])->assertOk();
        $call = CallLog::sole();
        $this->assertSame(['inbound', 'lead', $lead->id], [$call->direction, $call->subject_type, $call->subject_id]);
        $xml = $response->getContent();
        $this->assertStringContainsString('<Say>Thanks for calling Smart &amp; Co.</Say>', $xml);
        $this->assertStringContainsString('<Number>+15557770000</Number>', $xml);
        $this->assertSame(1, substr_count($xml, '<Number>'));

        $after = $this->twilio('voice/after', ['DialCallStatus' => 'no-answer'], ['call' => $call->id])->assertOk()->getContent();
        $this->assertStringContainsString('<Record ', $after);
        $sid = 'RE'.str_repeat('b', 32);
        $this->twilio('voice/recording', ['RecordingSid' => $sid, 'RecordingDuration' => '21', 'RecordingStatus' => 'completed'], ['call' => $call->id, 'voicemail' => 1])->assertNoContent();
        $call->refresh();
        $this->assertSame(['voicemail', $sid, 21], [$call->outcome, $call->recording_sid, $call->recording_seconds]);
        $this->assertSame(1, CrmNotification::query()->where('user_id', $user->id)->where('kind', 'voicemail')->count());

        Http::fake(['twilio.test/*' => Http::response('mp3-bytes', 200)]);
        Sanctum::actingAs($user);
        $this->getJson('/api/v1/phone/calls')->assertOk()->assertJsonPath('data.0.has_recording', true)->assertJsonPath('data.0.subject.id', $lead->id);
        $this->get("/api/v1/phone/calls/{$call->id}/recording")->assertOk()->assertHeader('Content-Type', 'audio/mpeg');
        $this->patchJson("/api/v1/phone/calls/{$call->id}", ['disposition' => 'Made up result'])->assertUnprocessable();
        $this->patchJson("/api/v1/phone/calls/{$call->id}", ['disposition' => 'Call back later', 'notes' => 'Wants a roof quote'])
            ->assertOk()->assertJsonPath('data.disposition', 'Call back later');
        // Staff without the grant who can't see the record can't play the recording.
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        $this->get("/api/v1/phone/calls/{$call->id}/recording")->assertNotFound();
    }

    public function test_a_direct_line_rings_only_its_staff_member(): void
    {
        $this->configure();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $dana = User::factory()->create(['role' => UserRole::Staff, 'call_phone' => '+15557771111', 'name' => 'Dana']);
        $sam = User::factory()->create(['role' => UserRole::Staff, 'call_phone' => '+15557772222', 'name' => 'Sam']);
        PhoneSettings::write([...PhoneSettings::read(), 'ring_user_ids' => [$sam->id], 'greeting' => 'Thanks for calling.'], null);

        Sanctum::actingAs($admin);
        $settings = $this->getJson('/api/v1/phone/settings')->assertOk()->json('data');
        $body = fn (array $direct): array => [...collect($settings)->only(['ring_user_ids', 'greeting', 'ring_seconds', 'voicemail', 'voicemail_prompt', 'record_calls', 'dispositions', 'texts'])->all(), 'direct_numbers' => $direct];
        $this->putJson('/api/v1/phone/settings', $body([$dana->id => '555-010-0000']))->assertUnprocessable()->assertJsonValidationErrors("direct_numbers.{$dana->id}");
        $this->putJson('/api/v1/phone/settings', $body([$dana->id => '(555) 303-4040', $sam->id => '555 303 4040']))->assertUnprocessable();
        $staff = $this->putJson('/api/v1/phone/settings', $body([$dana->id => '(555) 303-4040']))->assertOk()->json('data.staff');
        $this->assertSame('(555) 303-4040', collect($staff)->firstWhere('id', $dana->id)['direct_number']);
        $this->assertSame('+15553034040', $dana->fresh()->direct_number);

        $xml = $this->twilio('voice/incoming', ['From' => '+15558889999', 'To' => '+15553034040', 'CallSid' => 'CA'.str_repeat('d', 32)])->assertOk()->getContent();
        $this->assertStringContainsString('<Number>+15557771111</Number>', $xml);
        $this->assertStringNotContainsString('+15557772222', $xml);
        $this->assertStringNotContainsString('Thanks for calling.', $xml);
        $this->assertSame($dana->id, CallLog::query()->where('provider_sid', 'CA'.str_repeat('d', 32))->value('user_id'));

        // The business number still rings the usual people with the greeting.
        $xml = $this->twilio('voice/incoming', ['From' => '+15558889999', 'To' => '+15550100000', 'CallSid' => 'CA'.str_repeat('e', 32)])->assertOk()->getContent();
        $this->assertStringContainsString('<Number>+15557772222</Number>', $xml);
        $this->assertStringContainsString('Thanks for calling.', $xml);

        // Clearing the field frees the line.
        $this->putJson('/api/v1/phone/settings', $body([$dana->id => '']))->assertOk();
        $this->assertNull($dana->fresh()->direct_number);
    }

    public function test_placing_a_call_rings_the_staff_phone_then_dials_the_customer(): void
    {
        $this->configure();
        Http::fake(['twilio.test/*' => Http::response(['sid' => 'CA'.str_repeat('c', 32), 'status' => 'queued'], 201)]);
        $user = $this->phoneUser();
        Sanctum::actingAs($user);
        $this->postJson('/api/v1/phone/calls', ['phone' => '5551112222'])->assertUnprocessable()->assertJsonValidationErrors('call_phone');
        $this->putJson('/api/v1/phone/my-phone', ['call_phone' => 'nope'])->assertUnprocessable();
        $this->putJson('/api/v1/phone/my-phone', ['call_phone' => '(555) 333-0000'])->assertOk()->assertJsonPath('data.call_phone', '+15553330000');

        $this->postJson('/api/v1/phone/calls', ['phone' => '5551112222'])->assertCreated()->assertJsonPath('data.status', 'queued');
        $call = CallLog::sole();
        Http::assertSent(fn (HttpRequest $request) => str_ends_with($request->url(), '/Calls.json') && $request['To'] === '+15553330000'
            && $request['Url'] === self::BASE.'/voice/connect?call='.$call->id);

        $xml = $this->twilio('voice/connect', ['CallSid' => $call->provider_sid], ['call' => $call->id])->assertOk()->getContent();
        $this->assertStringContainsString('callerId="+15550100000"', $xml);
        $this->assertStringContainsString('<Number>+15551112222</Number>', $xml);
        $this->twilio('voice/dialed', ['DialCallStatus' => 'completed', 'DialCallDuration' => '95'], ['call' => $call->id])->assertOk();
        $this->twilio('voice/status', ['CallStatus' => 'completed'], ['call' => $call->id])->assertNoContent();
        $call->refresh();
        $this->assertSame(['answered', 95, 2, 'completed'], [$call->outcome, $call->duration_seconds, $call->duration_minutes, $call->status]);
    }

    public function test_only_administrators_change_phone_settings_and_automatic_texts_follow_them(): void
    {
        $this->configure();
        Http::fake(['twilio.test/*' => Http::response(['sid' => 'SM'.str_repeat('d', 32), 'status' => 'queued'], 201)]);
        Sanctum::actingAs($this->phoneUser());
        $this->getJson('/api/v1/phone/settings')->assertForbidden();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $settings = $this->getJson('/api/v1/phone/settings')->assertOk()->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.webhooks.sms', self::BASE.'/sms')->json('data');
        $this->putJson('/api/v1/phone/settings', [...$settings, 'texts' => ['made_up' => ['enabled' => true, 'body' => 'x']]])->assertUnprocessable();
        $texts = $settings['texts'];
        $texts['invoice_sent'] = ['enabled' => true, 'body' => 'Invoice {document_number} is ready: {document_link}'];
        $this->putJson('/api/v1/phone/settings', [...$settings, 'texts' => $texts, 'dispositions' => ['Booked', 'Not now']])
            ->assertOk()->assertJsonPath('data.texts.invoice_sent.enabled', true)->assertJsonPath('data.dispositions', ['Booked', 'Not now']);

        $this->assertNull(Texts::automatic('estimate_sent', '5551234567', []));
        $sent = Texts::automatic('invoice_sent', '5551234567', ['document_number' => 'INV-7', 'document_link' => 'https://x.test/i/7']);
        $this->assertSame('Invoice INV-7 is ready: https://x.test/i/7', $sent?->body);
        $this->assertSame('invoice_sent', $sent?->trigger);
        Http::assertSentCount(1);
    }

    public function test_automatic_texts_go_out_with_invoices_payments_and_the_day_before_a_visit(): void
    {
        $this->configure();
        Http::fake(['twilio.test/*' => Http::sequence()->whenEmpty(Http::response(['sid' => 'SM'.str_repeat('e', 32), 'status' => 'queued'], 201))]);
        $settings = PhoneSettings::read();
        foreach (['invoice_sent', 'payment_received', 'appointment_reminder'] as $key) {
            $settings['texts'][$key]['enabled'] = true;
        }
        PhoneSettings::write($settings, null);
        $account = CustomerAccount::factory()->create(['phone' => '555-000-1111']);
        User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => ['invoices', 'projects'], 'contact_phone' => '(555) 222-3333', 'name' => 'Pat Rivera']);
        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $invoice = new SalesDocument;
        $invoice->forceFill([
            'customer_account_id' => $account->id, 'created_by' => $staff->id, 'kind' => 'invoice', 'status' => 'draft', 'title' => 'Roof', 'revision' => 1,
            'due_date' => now()->addDays(10)->toDateString(), 'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 125000]],
            'total_cents' => 125000, 'subtotal_cents' => 125000,
        ])->save();
        Sanctum::actingAs($staff);
        $this->postJson("/api/v1/sales/documents/{$invoice->id}/transition", ['action' => 'publish', 'revision' => 1, 'notify' => true])->assertOk();
        $text = TextMessage::query()->where('trigger', 'invoice_sent')->sole();
        $this->assertSame(['+15552223333', 'customer', $account->id], [$text->phone, $text->subject_type, $text->subject_id]);
        $this->assertStringStartsWith('Hi Pat,', $text->body);
        $this->assertStringContainsString('$1,250.00', $text->body);

        $this->postJson("/api/v1/sales/documents/{$invoice->id}/payments", ['amount_cents' => 50000, 'paid_on' => now()->toDateString(), 'method' => 'check'])->assertCreated();
        $this->assertStringContainsString('$500.00', TextMessage::query()->where('trigger', 'payment_received')->sole()->body);

        // The day before a visit: once, and only for scheduled ones.
        $tomorrow = now('America/New_York')->addDay()->setTime(14, 30);
        $visit = new Appointment;
        $visit->forceFill(['title' => 'Roof inspection', 'starts_at' => $tomorrow->utc(), 'ends_at' => $tomorrow->copy()->addHour()->utc(), 'status' => 'scheduled',
            'customer_account_id' => $account->id, 'created_by' => $staff->id])->save();
        $this->artisan('crm:text-appointment-reminders')->assertSuccessful();
        $this->artisan('crm:text-appointment-reminders')->assertSuccessful();
        $reminder = TextMessage::query()->where('trigger', 'appointment_reminder')->sole();
        $this->assertStringContainsString('2:30 PM', $reminder->body);
    }
}
