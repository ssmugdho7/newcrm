<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\AgreementTemplate;
use App\Models\Lead;
use App\Models\LeadSource;
use App\Models\SolarAnalysis;
use App\Models\SolarEquipment;
use App\Models\SolarProposal;
use App\Models\User;
use App\Notifications\SolarProposalMail;
use App\Support\Permissions;
use App\Support\Solar\SolarCalculator;
use App\Support\Solar\SolarSettings;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SolarTest extends TestCase
{
    use RefreshDatabase;

    private function solarStaff(array $more = []): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SOLAR_MANAGE, ...$more]]);
    }

    private function person(array $more = []): array
    {
        return $more + ['first_name' => 'Rosa', 'last_name' => 'Diaz', 'email' => 'rosa@example.test', 'phone' => '(305) 555-0142',
            'address' => '12 Palm Way', 'city' => 'Miami', 'state' => 'FL', 'zip' => '33101', 'annual_consumption_kwh' => 12000];
    }

    public function test_the_numbers_match_the_old_solar_module(): void
    {
        // An old analysis: 20 x 440 W panels, Google roof output 12,107.94 kWh after 14% losses, $1,800 a panel.
        $result = SolarCalculator::run(SolarSettings::defaults(), ['consumption_kwh' => 12000, 'panel_watts' => 440, 'monthly_bill_cents' => 17995],
            ['panel_capacity_watts' => 440, 'configs' => [['panels' => 12, 'yearly_dc_kwh' => 8000], ['panels' => 20, 'yearly_dc_kwh' => 12107.94 / 0.86], ['panels' => 30, 'yearly_dc_kwh' => 21000]]]);
        $this->assertSame([20, 8.8, 12107.94, 100.9, 3600000, 183099, 16.21], [$result['panel_count'], $result['system_kw'], $result['annual_production_kwh'],
            $result['offset_pct'], $result['price_cents'], $result['year1_savings_cents'], $result['payback_years']]);
        $this->assertSame('google_solar', $result['source']);
        $this->assertSame(1080000, $result['finance']['tax_credit_cents']);
        $this->assertCount(12, $result['monthly']);

        // Quick estimate: 1.65 kWh a day for panels of 420 W and up; price per watt when chosen.
        $quick = SolarCalculator::run(['pricing_mode' => 'watt', 'price_per_watt' => 3] + SolarSettings::defaults(), ['consumption_kwh' => 12000, 'panel_watts' => 440], null);
        $this->assertSame([20, 12045.0, 'estimate', 2640000], [$quick['panel_count'], $quick['annual_production_kwh'], $quick['source'], $quick['price_cents']]);
    }

    public function test_staff_with_the_grant_make_an_analysis_proposal_and_contract(): void
    {
        Notification::fake();
        Http::fake();
        $plain = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        Sanctum::actingAs($plain);
        $this->getJson('/api/v1/solar/analyses')->assertForbidden();
        $this->postJson('/api/v1/solar/analyses', $this->person())->assertForbidden();

        $staff = $this->solarStaff([Permissions::SALES_MANAGE]);
        Sanctum::actingAs($staff);
        $panel = SolarEquipment::query()->create(['kind' => 'panel', 'manufacturer' => 'Acme', 'model' => 'P400', 'watts' => 400, 'sale_price_cents' => 150000]);
        $this->postJson('/api/v1/solar/analyses', ['first_name' => 'Rosa', 'address' => 'x'])->assertUnprocessable()->assertJsonValidationErrors('annual_consumption_kwh');
        $created = $this->postJson('/api/v1/solar/analyses', $this->person(['panel_equipment_id' => $panel->id, 'annual_consumption_kwh' => null, 'average_monthly_bill' => 175]))
            ->assertCreated()->json('data');
        // $175 a month: ($175 - $15) / $0.16 x 12 = 12,000 kWh; 400 W panels make 1.5 kWh a day; $1,500 each.
        $this->assertSame([12000, 22, 'estimate', 3300000, 'Acme P400'], [(int) $created['annual_consumption_kwh'], $created['panel_count'], $created['source'], $created['price_cents'], $created['panel']]);
        Http::assertNothingSent(); // No Google key here.

        $this->getJson('/api/v1/solar/analyses?q[]=Rosa')->assertUnprocessable()->assertJsonValidationErrors('q');
        $this->postJson("/api/v1/solar/analyses/{$created['id']}/lead")->assertCreated();
        $analysis = SolarAnalysis::query()->findOrFail($created['id']);
        $lead = Lead::query()->findOrFail($analysis->lead_id);
        $this->assertSame(['Rosa Diaz', 'Solar Portal', 'lead_created'], [$lead->name, LeadSource::query()->where('key', $lead->source)->value('name'), $analysis->status]);
        $this->postJson("/api/v1/solar/analyses/{$created['id']}/lead")->assertStatus(409);

        $data = $this->postJson("/api/v1/solar/analyses/{$created['id']}/proposals")->assertCreated()->json('data');
        $this->postJson("/api/v1/solar/analyses/{$created['id']}/proposals")->assertCreated();
        $this->assertSame(1, SolarProposal::query()->count(), 'An open proposal is reused.');
        $proposal = SolarProposal::query()->sole();
        $this->postJson("/api/v1/solar/proposals/{$proposal->id}/send", ['email' => 'rosa@example.test', 'message' => 'Here it is.'])->assertOk();
        Notification::assertSentOnDemand(SolarProposalMail::class);
        $this->assertSame('sent', $proposal->fresh()->status);
        $this->assertStringEndsWith('/solar/proposal/'.$proposal->public_token, $data['proposals_list'][0]['url']);

        $template = AgreementTemplate::query()->create(['kind' => 'contract', 'name' => 'Cash', 'content_format' => 'html',
            'content' => '<p>{customer_name} at {property_address}: {panel_count} x {panel_watts} W ({panel_brand}), {system_price}. Initial: {solar_initial:key_terms} {companyname}</p>']);
        $made = $this->postJson("/api/v1/solar/analyses/{$created['id']}/contracts", ['template_id' => $template->id])->assertCreated()->json('data');
        $agreement = Agreement::query()->findOrFail($made['id']);
        $this->assertSame(['contract', 'draft', $lead->id, $analysis->id, 3300000], [$agreement->kind, $agreement->status, $agreement->lead_id, $agreement->solar_analysis_id, $agreement->value_cents]);
        $this->assertStringContainsString('Rosa Diaz at 12 Palm Way, Miami, FL 33101: 22 x 400 W (Acme P400), $33,000.00. Initial: {customer_initials} {companyname}', $agreement->content);

        // Contracts belong to Sales: the Solar grant alone can't make them.
        Sanctum::actingAs($this->solarStaff());
        $this->postJson("/api/v1/solar/analyses/{$created['id']}/contracts", ['template_id' => $template->id])->assertForbidden();
        $this->deleteJson("/api/v1/solar/analyses/{$created['id']}", ['confirmation' => 'nope'])->assertUnprocessable();
        $this->deleteJson("/api/v1/solar/analyses/{$created['id']}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame(0, SolarProposal::query()->count());
        $this->assertNull($agreement->fresh()->solar_analysis_id);
    }

    public function test_google_roof_data_sizes_the_system_when_a_key_is_set(): void
    {
        config(['services.google_solar' => ['key' => 'k', 'geocoding_key' => '', 'solar_base' => 'https://solar.test', 'maps_base' => 'https://maps.test']]);
        Http::fake([
            'maps.test/*' => Http::response(['results' => [['geometry' => ['location' => ['lat' => 25.77, 'lng' => -80.19]]]]]),
            'solar.test/*' => Http::response(['imageryQuality' => 'HIGH', 'solarPotential' => ['panelCapacityWatts' => 400,
                'solarPanelConfigs' => [['panelsCount' => 10, 'yearlyEnergyDcKwh' => 6000], ['panelsCount' => 24, 'yearlyEnergyDcKwh' => 15000]]]]),
        ]);
        Sanctum::actingAs($this->solarStaff());
        $data = $this->postJson('/api/v1/solar/analyses', $this->person())->assertCreated()->json('data');
        // 15,000 kWh x 440/400 x 0.86 = 14,190 kWh is closer to 12,000 than 5,676.
        $this->assertSame([24, 'google_solar', 'HIGH', 14190.0], [$data['panel_count'], $data['source'], $data['imagery_quality'], (float) $data['annual_production_kwh']]);

        // An address Google can't place falls back to the quick estimate.
        config(['services.google_solar.maps_base' => 'https://nowhere.test']);
        Http::fake(['nowhere.test/*' => Http::response(['results' => []])]);
        $fallback = $this->postJson('/api/v1/solar/analyses', $this->person())->assertCreated()->json('data');
        $this->assertSame('estimate', $fallback['source']);
    }

    public function test_the_public_calculator_makes_a_lead_and_the_customer_answers_the_proposal(): void
    {
        Http::fake();
        $this->getJson('/api/v1/public/solar/calculator')->assertNotFound();
        $this->postJson('/api/v1/public/solar/estimate', $this->person())->assertNotFound();
        User::factory()->create(['role' => UserRole::Admin]);
        SolarSettings::write(['public_enabled' => true], null);

        $this->getJson('/api/v1/public/solar/calculator')->assertOk()->assertJsonPath('data.default_state', 'FL');
        $this->postJson('/api/v1/public/solar/estimate', $this->person(['phone' => '555']))->assertUnprocessable()->assertJsonValidationErrors('phone');
        $token = $this->postJson('/api/v1/public/solar/estimate', $this->person())->assertCreated()->json('data.token');
        $analysis = SolarAnalysis::query()->where('public_token', $token)->sole();
        $lead = Lead::query()->sole();
        $this->assertSame([$lead->id, '+1 305-555-0142', 'lead_created'], [$analysis->lead_id, $lead->phone, $analysis->status]);
        $this->getJson("/api/v1/public/solar/reports/{$token}")->assertOk()->assertJsonPath('data.panel_count', 20)->assertJsonMissingPath('data.email');

        // Three tries a minute from one address.
        $this->postJson('/api/v1/public/solar/estimate', $this->person())->assertStatus(429);
        RateLimiter::for('crm-solar', fn () => Limit::none());

        // The same person again joins their lead; a bot filling the hidden field saves nothing.
        $this->postJson('/api/v1/public/solar/estimate', $this->person())->assertCreated();
        $this->postJson('/api/v1/public/solar/estimate', $this->person(['email' => 'bot@example.test', 'company_website' => 'spam']))->assertCreated();
        $this->assertSame(1, Lead::query()->count());
        $this->assertSame(2, SolarAnalysis::query()->count());
        $this->assertSame(1, $lead->notes()->count());

        $proposal = $analysis->proposals()->create(['title' => 'Rosa Solar Proposal', 'status' => 'sent', 'expires_on' => now()->addDays(30)->toDateString()]);
        $path = "/api/v1/public/solar/proposals/{$proposal->public_token}";
        $this->getJson($path)->assertOk()->assertJsonPath('data.open', true)->assertJsonPath('data.report.system_kw', 8.8);
        $this->postJson("{$path}/comments", ['name' => 'Rosa', 'body' => 'Does it include a battery?'])->assertCreated()->assertJsonPath('data.comments.0.body', 'Does it include a battery?');
        $this->postJson("{$path}/answer", ['decision' => 'accept'])->assertUnprocessable()->assertJsonValidationErrors(['name', 'email']);
        $this->postJson("{$path}/answer", ['decision' => 'accept', 'name' => 'Rosa Diaz', 'email' => 'rosa@example.test'])->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->postJson("{$path}/answer", ['decision' => 'decline'])->assertStatus(409);
        $this->getJson('/api/v1/public/solar/proposals/'.str_repeat('a', 48))->assertNotFound();
    }

    public function test_settings_equipment_and_utilities(): void
    {
        Sanctum::actingAs($this->solarStaff());
        $data = $this->getJson('/api/v1/solar/settings')->assertOk()->json('data');
        $this->assertSame([1800, 'panel', false], [$data['settings']['price_per_panel'], $data['settings']['pricing_mode'], $data['settings']['public_enabled']]);
        $input = ['pricing_mode' => 'watt', 'required_quality' => 'BASE', 'default_state' => 'FL', 'public_enabled' => true, 'public_create_lead' => false]
            + array_map(fn ($value) => $value, array_intersect_key($data['settings'], SolarSettings::numbers()));
        $this->putJson('/api/v1/solar/settings', $input)->assertUnprocessable()->assertJsonValidationErrors('price_per_watt');
        $this->putJson('/api/v1/solar/settings', ['price_per_watt' => 3.1] + $input)->assertOk()->assertJsonPath('data.settings.pricing_mode', 'watt');
        $this->assertFalse(SolarSettings::untouched());

        $this->postJson('/api/v1/solar/equipment', ['kind' => 'panel', 'manufacturer' => 'Generic', 'model' => '440 W', 'watts' => 440, 'sale_price' => 0])->assertCreated();
        $id = SolarEquipment::query()->value('id');
        $this->putJson("/api/v1/solar/equipment/{$id}", ['kind' => 'panel', 'manufacturer' => 'Generic', 'model' => '440 W', 'watts' => 440, 'active' => false])->assertOk();
        $this->assertFalse(SolarEquipment::query()->findOrFail($id)->active);
        $this->deleteJson("/api/v1/solar/equipment/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->postJson('/api/v1/solar/utilities', ['name' => 'Florida Power & Light', 'short_name' => 'FPL', 'website' => 'not a url'])->assertUnprocessable();
        $this->postJson('/api/v1/solar/utilities', ['name' => 'Florida Power & Light', 'short_name' => 'FPL'])->assertCreated()->assertJsonPath('data.utilities.0.short_name', 'FPL');
    }
}
