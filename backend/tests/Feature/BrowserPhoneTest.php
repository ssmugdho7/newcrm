<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CallLog;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Phone\PhoneSettings;
use App\Support\Phone\Twilio;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BrowserPhoneTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.twilio.account_sid' => 'AC'.str_repeat('1', 32), 'services.twilio.auth_token' => 'test-token', 'services.twilio.from' => '+15551112222', 'services.twilio.browser_enabled' => true, 'services.twilio.api_key_sid' => 'SK'.str_repeat('2', 32), 'services.twilio.api_key_secret' => 'test-key-secret', 'services.twilio.application_sid' => 'AP'.str_repeat('3', 32)]);
        Http::preventStrayRequests();
    }

    private function staff(bool $grant = true): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'permissions' => $grant ? [Permissions::PHONE_USE] : []]);
    }

    private function hook(string $path, array $body, array $query = [])
    {
        $url = Twilio::webhookUrl($path, $query);
        ksort($body);
        $signed = $url;
        foreach ($body as $k => $v) {
            $signed .= $k.$v;
        }

        return $this->withHeaders(['X-Twilio-Signature' => base64_encode(hash_hmac('sha1', $signed, 'test-token', true))])->post('/api/v1/public/webhooks/twilio/'.$path.($query ? '?'.http_build_query($query) : ''), $body);
    }

    public function test_only_people_who_can_call_from_the_browser_get_the_floating_phone(): void
    {
        $as = function (User $user): TestResponse {
            Sanctum::actingAs($user);

            return $this->getJson('/api/v1/auth/me')->assertOk();
        };
        $as($this->staff())->assertJsonPath('data.browser_phone', true);
        $as($this->staff(false))->assertJsonPath('data.browser_phone', false);
        $as(User::factory()->create(['role' => UserRole::Customer]))->assertJsonMissingPath('data.browser_phone');
        config(['services.twilio.browser_enabled' => false]);
        $as($this->staff())->assertJsonPath('data.browser_phone', false);
    }

    public function test_tokens_require_phone_access_and_are_identity_scoped(): void
    {
        $this->postJson('/api/v1/phone/browser-token')->assertUnauthorized();
        Sanctum::actingAs($this->staff(false));
        $this->postJson('/api/v1/phone/browser-token')->assertForbidden();
        Sanctum::actingAs($u = $this->staff());
        $r = $this->postJson('/api/v1/phone/browser-token')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $jwt = $r->json('data.token');
        $p = json_decode(base64_decode(strtr(explode('.', $jwt)[1], '-_', '+/')), true);
        $this->assertSame(Twilio::identity($u->id), $p['grants']['identity']);
        $this->assertTrue($p['grants']['voice']['incoming']['allow']);
        $this->assertGreaterThanOrEqual(time() + 3598, $p['exp']);
        $this->assertLessThanOrEqual(time() + 3600, $p['exp']);
        $this->assertStringNotContainsString('test-key-secret', $r->getContent());
        $u->forceFill(['disabled_at' => now()])->save();
        $this->postJson('/api/v1/phone/browser-token')->assertUnauthorized();
    }

    public function test_browser_dial_needs_no_personal_phone_and_rejects_impersonation(): void
    {
        Sanctum::actingAs($u = $this->staff());
        $r = $this->postJson('/api/v1/phone/calls', ['phone' => '5553334444', 'browser' => true])->assertCreated();
        $id = $r->json('data.id');
        Http::assertNothingSent();
        $b = ['Call' => (string) $id, 'CallSid' => 'CA'.str_repeat('4', 32), 'From' => 'client:'.Twilio::identity($u->id)];
        $this->post('/api/v1/public/webhooks/twilio/voice/browser', $b)->assertForbidden();
        $this->hook('voice/browser', [...$b, 'From' => 'client:'.Twilio::identity($u->id + 1)])->assertForbidden();
        $xml = $this->hook('voice/browser', $b)->assertOk()->getContent();
        $this->assertStringContainsString('callerId="+15551112222"', $xml);
        $this->assertStringContainsString('<Number>+15553334444</Number>', $xml);
        $this->hook('voice/browser', [...$b, 'CallSid' => 'CA'.str_repeat('5', 32)])->assertForbidden();
        $this->assertSame($b['CallSid'], CallLog::find($id)->provider_sid);
        $this->hook('voice/dialed', ['DialCallStatus' => 'completed', 'DialCallDuration' => '12'], ['call' => $id])->assertOk();
        $this->assertSame('completed', CallLog::find($id)->status);
    }

    public function test_main_number_rings_permitted_browsers_instead_of_mistaken_direct_assignment(): void
    {
        $a = $this->staff();
        $b = $this->staff();
        $denied = $this->staff(false);
        $b->forceFill(['direct_number' => Twilio::from()])->save();
        PhoneSettings::write([...PhoneSettings::defaults(), 'ring_user_ids' => [$a->id, $b->id, $denied->id]], null);
        $f = ['CallSid' => 'CA'.str_repeat('6', 32), 'From' => '+15559990000', 'To' => Twilio::from()];
        $xml = $this->hook('voice/incoming', $f)->assertOk()->getContent();
        foreach ([$a, $b] as $u) {
            $this->assertStringContainsString('<Identity>'.Twilio::identity($u->id).'</Identity>', $xml);
        }$this->assertStringNotContainsString('<Identity>'.Twilio::identity($denied->id).'</Identity>', $xml);
        $this->assertStringNotContainsString('<Number>', $xml);
        $call = CallLog::first();
        $this->hook('voice/browser-answer', ['ParentCallSid' => $f['CallSid'], 'To' => 'client:'.Twilio::identity($a->id), 'CallStatus' => 'in-progress'], ['call' => $call->id, 'user' => $a->id])->assertNoContent();
        $this->assertSame($a->id, $call->fresh()->user_id);
    }

    public function test_the_phone_lists_colleagues_direct_lines_only(): void
    {
        $line = fn (string $name, ?string $number, array $extra = []): User => tap(
            User::factory()->create(['role' => UserRole::Staff, 'name' => $name, ...$extra]),
            fn (User $user) => $user->forceFill(['direct_number' => $number, 'call_phone' => '+15557770000'])->save(),
        );
        $second = $line('Zed Second', '+15554440002');
        $first = $line('Amy First', '+15554440001');
        $line('No Line', null);
        $line('Business Number', Twilio::from());
        $line('Left Company', '+15554440003')->forceFill(['disabled_at' => now()])->save();
        $me = $this->staff();
        $me->forceFill(['direct_number' => '+15554440004'])->save();

        $this->getJson('/api/v1/phone/staff')->assertUnauthorized();
        foreach ([$this->staff(false), User::factory()->create(['role' => UserRole::Customer])] as $denied) {
            Sanctum::actingAs($denied);
            $this->getJson('/api/v1/phone/staff')->assertForbidden();
        }
        Sanctum::actingAs($me);
        $this->getJson('/api/v1/phone/staff')->assertOk()->assertExactJson(['data' => [
            ['id' => $first->id, 'name' => 'Amy First', 'phone' => '+15554440001', 'display' => '(555) 444-0001'],
            ['id' => $second->id, 'name' => 'Zed Second', 'phone' => '+15554440002', 'display' => '(555) 444-0002'],
        ]]);
    }

    public function test_direct_lines_ring_assigned_browser_and_no_answer_uses_voicemail(): void
    {
        $a = $this->staff();
        $b = $this->staff();
        $a->forceFill(['direct_number' => '+15554445555'])->save();
        PhoneSettings::write([...PhoneSettings::defaults(), 'ring_user_ids' => [$b->id]], null);
        $xml = $this->hook('voice/incoming', ['CallSid' => 'CA'.str_repeat('7', 32), 'From' => '+15559990000', 'To' => $a->direct_number])->assertOk()->getContent();
        $this->assertStringContainsString('<Identity>'.Twilio::identity($a->id).'</Identity>', $xml);
        $this->assertStringNotContainsString('<Identity>'.Twilio::identity($b->id).'</Identity>', $xml);
        $r = $this->hook('voice/after', ['DialCallStatus' => 'no-answer'], ['call' => CallLog::first()->id])->assertOk();
        $this->assertStringContainsString('<Record', $r->getContent());
    }
}
