<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadForm;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class FacebookLeadsTest extends TestCase
{
    use RefreshDatabase;

    private function configure(): void
    {
        DB::table('lead_sources')->insertOrIgnore(['key' => 'facebook', 'name' => 'Facebook', 'position' => 9, 'created_at' => now(), 'updated_at' => now()]);
        config(['services.facebook_leads' => ['app_secret' => 'app-secret', 'verify_token' => 'verify-me', 'page_access_token' => 'page-token', 'graph_version' => 'v25.0']]);
    }

    private function deliver(array $payload, ?string $secret = 'app-secret'): TestResponse
    {
        $body = json_encode($payload);
        $headers = ['CONTENT_TYPE' => 'application/json'];
        if ($secret !== null) {
            $headers['HTTP_X_HUB_SIGNATURE_256'] = 'sha256='.hash_hmac('sha256', $body, $secret);
        }

        return $this->call('POST', '/api/v1/public/webhooks/facebook-leads', [], [], [], $headers, $body);
    }

    private function leadgen(string $id, string $form = '555'): array
    {
        return ['object' => 'page', 'entry' => [['id' => '42', 'time' => 1, 'changes' => [['field' => 'leadgen', 'value' => ['leadgen_id' => $id, 'form_id' => $form, 'page_id' => '42']]]]]];
    }

    public function test_the_webhook_is_off_until_configured_and_checks_the_verify_token_and_signature(): void
    {
        $this->get('/api/v1/public/webhooks/facebook-leads?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1')->assertNotFound();
        $this->deliver($this->leadgen('1'))->assertNotFound();

        $this->configure();
        $this->get('/api/v1/public/webhooks/facebook-leads?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123')->assertForbidden();
        $this->get('/api/v1/public/webhooks/facebook-leads?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=1158201444')
            ->assertOk()->assertSeeText('1158201444');
        Http::fake();
        $this->deliver($this->leadgen('1'), null)->assertForbidden();
        $this->deliver($this->leadgen('1'), 'not-the-secret')->assertForbidden();
        Http::assertNothingSent();
    }

    public function test_a_signed_leadgen_change_becomes_one_routed_lead(): void
    {
        $this->configure();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $rep = User::factory()->create(['role' => UserRole::Staff]);
        $second = User::factory()->create(['role' => UserRole::Staff]);
        $this->withToken($admin->createToken('t')->plainTextToken);
        $this->postJson('/api/v1/lead-forms', ['name' => 'Any Facebook form', 'channel' => 'facebook', 'source' => 'facebook', 'status' => 'new', 'fields' => []])->assertCreated();
        $routed = $this->postJson('/api/v1/lead-forms', ['name' => 'Roof ad', 'channel' => 'facebook', 'facebook_form_id' => '555', 'source' => 'facebook',
            'status' => 'new', 'fields' => [], 'assignee_ids' => [$rep->id, $second->id], 'allow_duplicates' => false])->assertCreated()->json('data');
        $this->getJson('/api/v1/lead-forms')->assertJsonPath('meta.facebook.configured', true);
        // A Facebook route has no public web form page.
        $this->getJson("/api/v1/public/lead-forms/{$routed['key']}")->assertNotFound();

        Http::fake(['graph.facebook.com/v25.0/9001*' => Http::response(['id' => '9001', 'form_id' => '555', 'ad_name' => 'Spring roofs', 'field_data' => [
            ['name' => 'full_name', 'values' => ['Rita Lopez']], ['name' => 'email', 'values' => ['rita@example.test']],
            ['name' => 'phone_number', 'values' => ['+18135550100']], ['name' => 'what_needs_fixing?', 'values' => ['Leaking flat roof']],
        ]])]);
        $this->deliver($this->leadgen('9001'))->assertNoContent();
        $this->deliver($this->leadgen('9001'))->assertNoContent();

        $lead = Lead::sole();
        $this->assertSame(['Rita Lopez', 'rita@example.test', '+18135550100', 'facebook', 'facebook:9001', $routed['id']],
            [$lead->name, $lead->email, $lead->phone, $lead->source, $lead->external_id, $lead->lead_form_id]);
        $this->assertStringContainsString('What Needs Fixing: Leaking flat roof', $lead->description);
        $this->assertStringContainsString('Ad: Spring roofs', $lead->description);
        $this->assertEqualsCanonicalizing([$rep->id, $second->id], $lead->assignees()->pluck('users.id')->all());
        $this->assertSame(1, CrmNotification::where('user_id', $rep->id)->where('kind', 'lead.facebook')->count());
        $this->assertSame(1, CrmNotification::where('user_id', $second->id)->where('kind', 'lead.facebook')->count());
        Http::assertSent(fn ($request) => str_contains($request->url(), 'access_token=page-token'));

        // The same person through another ad adds a note instead of a duplicate (duplicates are off on this route).
        Http::fake(['graph.facebook.com/v25.0/9002*' => Http::response(['id' => '9002', 'form_id' => '555', 'field_data' => [
            ['name' => 'first_name', 'values' => ['Rita']], ['name' => 'last_name', 'values' => ['L']], ['name' => 'email', 'values' => ['rita@example.test']],
        ]])]);
        $this->deliver($this->leadgen('9002'))->assertNoContent();
        $this->assertSame(1, Lead::count());
        $this->assertSame(1, $lead->notes()->count());
        $this->assertSame(2, LeadForm::find($routed['id'])->submissions);
    }

    public function test_leads_from_other_forms_use_the_catch_all_route_and_nothing_is_filed_without_one(): void
    {
        $this->configure();
        Http::fake([
            'graph.facebook.com/v25.0/78*' => Http::response(['error' => ['message' => 'Unsupported get request']], 400),
            'graph.facebook.com/*' => Http::response(['id' => '77', 'form_id' => '999', 'field_data' => [['name' => 'full_name', 'values' => ['Sam Hill']]]]),
        ]);
        $this->deliver($this->leadgen('77', '999'))->assertNoContent();
        $this->assertSame(0, Lead::count());

        $form = new LeadForm(['name' => 'Catch all', 'channel' => 'facebook', 'source' => 'facebook', 'status' => 'new', 'fields' => []]);
        $form->created_by = User::factory()->create(['role' => UserRole::Admin])->id;
        $form->save();
        $this->deliver($this->leadgen('78', '999'))->assertNoContent();
        $this->assertSame(0, Lead::count());

        $this->deliver($this->leadgen('79', '999'))->assertNoContent();
        $this->assertSame($form->id, Lead::sole()->lead_form_id);
    }
}
