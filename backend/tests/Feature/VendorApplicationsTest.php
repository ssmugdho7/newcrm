<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use App\Models\Vendor;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class VendorApplicationsTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function apply(array $extra = []): TestResponse
    {
        return $this->post('/api/v1/public/vendor-application', $extra + [
            'name' => 'Gulf Gutters LLC', 'contact_name' => 'Gina Gulf', 'email' => 'Gina@Gulf.test', 'phone' => '555-0199', 'trade' => 'Gutters',
            'license_number' => 'CGC-1', 'insurance_expires_on' => '2030-01-31', 'about' => 'Seamless gutters, 12 years.',
        ], ['Accept' => 'application/json']);
    }

    public function test_a_subcontractor_applies_and_purchasing_staff_review_it(): void
    {
        Storage::fake('local');
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $reader = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);

        $this->getJson('/api/v1/public/vendor-application')->assertOk()->assertJsonStructure(['data' => ['company']]);
        $this->post('/api/v1/public/vendor-application', ['name' => 'X'], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors(['contact_name', 'email', 'phone', 'trade']);
        $this->apply(['certificate' => UploadedFile::fake()->create('run.exe', 5)])->assertUnprocessable()->assertJsonValidationErrors('certificate');
        $this->apply(['certificate' => UploadedFile::fake()->create('COI.pdf', 50, 'application/pdf')])->assertCreated();

        $vendor = Vendor::query()->sole();
        $this->assertSame(['subcontractor', 'gina@gulf.test', 'pending', false, null], [$vendor->type, $vendor->email, $vendor->application_status, $vendor->active, $vendor->created_by]);
        $this->assertStringContainsString('Seamless gutters', (string) $vendor->notes);
        $this->assertSame('Application · COI.pdf', $vendor->files()->sole()->name);
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $buyer->id, 'kind' => 'vendor.application']);
        $this->assertDatabaseMissing('crm_notifications', ['user_id' => $sales->id]);

        // Applying again adds a note; a filled honeypot is accepted but ignored.
        $this->apply()->assertCreated();
        $this->apply(['email' => 'bot@spam.test', 'company_fax' => 'x'])->assertCreated();
        $this->assertSame(1, Vendor::query()->count());
        $this->assertStringContainsString('Applied again', (string) $vendor->refresh()->notes);

        $this->as($reader);
        $this->getJson('/api/v1/vendors?application=pending')->assertJsonCount(1, 'data')->assertJsonPath('meta.pending_applications', 1)->assertJsonPath('data.0.application_status', 'pending');
        $this->postJson("/api/v1/vendors/{$vendor->id}/application", ['decision' => 'approve'])->assertForbidden();
        $this->as($sales);
        $this->postJson("/api/v1/vendors/{$vendor->id}/application", ['decision' => 'approve'])->assertForbidden();

        $this->as($buyer);
        $this->postJson("/api/v1/vendors/{$vendor->id}/application", ['decision' => 'maybe'])->assertUnprocessable();
        $this->postJson("/api/v1/vendors/{$vendor->id}/application", ['decision' => 'approve'])->assertOk()->assertJsonPath('data.active', true);
        $this->postJson("/api/v1/vendors/{$vendor->id}/application", ['decision' => 'approve'])->assertConflict();
        $this->assertSame($buyer->id, $vendor->refresh()->reviewed_by);
        $this->getJson('/api/v1/vendors?application=pending')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/vendors/{$vendor->id}")->assertJsonPath('data.application_status', 'approved');

        $staffAdded = $this->postJson('/api/v1/vendors', ['type' => 'supplier', 'name' => 'Lumber Co'])->json('data.id');
        $this->postJson("/api/v1/vendors/{$staffAdded}/application", ['decision' => 'reject'])->assertConflict();
        $this->postJson("/api/v1/vendors/{$vendor->id}/application", ['decision' => 'reject'])->assertOk()->assertJsonPath('data.active', false);
    }
}
