<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use App\Models\Vendor;
use App\Notifications\VendorPortalMail;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class VendorPortalTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function signedOut(): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken('');
    }

    public function test_a_vendor_sees_only_their_own_live_records_and_sends_documents(): void
    {
        Notification::fake();
        Storage::fake('local');
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $reader = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $make = function (string $name, ?string $email) use ($buyer): Vendor {
            $vendor = new Vendor;
            $vendor->forceFill(['type' => 'subcontractor', 'name' => $name, 'email' => $email, 'active' => true, 'created_by' => $buyer->id])->save();

            return $vendor;
        };
        $ace = $make('Ace Roofing', 'al@ace.test');
        $other = $make('Other Co', null);

        $this->as($buyer);
        $draft = $this->postJson('/api/v1/purchase-orders', ['vendor_id' => $ace->id, 'title' => 'Draft order', 'notes' => 'secret margin note', 'items' => [['description' => 'X', 'quantity' => 1, 'unit_cents' => 100]]])->json('data.id');
        $live = $this->postJson('/api/v1/purchase-orders', ['vendor_id' => $ace->id, 'title' => 'Shingles', 'notes' => 'secret margin note', 'items' => [['description' => 'Bundle', 'quantity' => 2, 'unit_cents' => 3000]]])->json('data.id');
        $this->postJson("/api/v1/purchase-orders/{$live}/transition", ['revision' => 1, 'action' => 'send']);
        $this->postJson('/api/v1/purchase-orders', ['vendor_id' => $other->id, 'title' => 'Not yours', 'items' => [['description' => 'Y', 'quantity' => 1, 'unit_cents' => 1]]]);
        $this->postJson('/api/v1/vendor-bills', ['vendor_id' => $ace->id, 'title' => 'Roof labor', 'amount_cents' => 50000, 'billed_on' => now()->toDateString()]);

        $this->as($reader);
        $this->postJson("/api/v1/vendors/{$ace->id}/portal", ['action' => 'enable'])->assertForbidden();
        $this->as($buyer);
        $this->postJson("/api/v1/vendors/{$other->id}/portal", ['action' => 'email'])->assertUnprocessable();
        $link = $this->postJson("/api/v1/vendors/{$ace->id}/portal", ['action' => 'email'])->assertOk()->json('data.portal_link');
        $this->assertMatchesRegularExpression('#^/vendor-portal/'.$ace->id.'/[A-Za-z0-9]{40}$#', $link);
        Notification::assertSentOnDemand(VendorPortalMail::class);
        $this->assertSame($link, $this->postJson("/api/v1/vendors/{$ace->id}/portal", ['action' => 'enable'])->json('data.portal_link'));
        $this->getJson("/api/v1/vendors/{$ace->id}")->assertJsonPath('data.portal_link', $link)->assertJsonMissingPath('data.portal_hash');

        [, , $id, $hash] = explode('/', $link);
        $this->signedOut();
        $view = $this->getJson("/api/v1/public/vendor-portal/{$id}/{$hash}")->assertOk()
            ->assertJsonCount(1, 'data.orders')->assertJsonPath('data.orders.0.title', 'Shingles')
            ->assertJsonCount(1, 'data.bills')->assertJsonPath('data.bills.0.balance_cents', 50000)->json('data');
        $this->assertStringNotContainsString('secret margin', json_encode($view));
        $this->assertStringNotContainsString('Not yours', json_encode($view));
        $this->assertStringNotContainsString($buyer->name, json_encode($view));
        $this->getJson("/api/v1/public/vendor-portal/{$other->id}/{$hash}")->assertNotFound();

        $this->post("/api/v1/public/vendor-portal/{$id}/{$hash}/files", ['kind' => 'insurance', 'file' => UploadedFile::fake()->create('run.exe', 5)], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->post("/api/v1/public/vendor-portal/{$id}/{$hash}/files", ['kind' => 'insurance', 'insurance_expires_on' => now()->addYear()->toDateString(),
            'file' => UploadedFile::fake()->create('COI 2027.pdf', 40, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.insurance_warning', null)->assertJsonPath('data.documents.0.name', 'Portal · Certificate of insurance · COI 2027.pdf');
        $this->assertSame(now()->addYear()->toDateString(), $ace->refresh()->insurance_expires_on->toDateString());
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $buyer->id, 'kind' => 'vendor.document']);

        // Turning the portal off, or the vendor off, ends the link.
        $this->as($buyer);
        $this->postJson("/api/v1/vendors/{$ace->id}/portal", ['action' => 'disable'])->assertOk()->assertJsonPath('data.portal_link', null);
        $this->signedOut();
        $this->getJson("/api/v1/public/vendor-portal/{$id}/{$hash}")->assertNotFound();
        $this->as($buyer);
        $again = $this->postJson("/api/v1/vendors/{$ace->id}/portal", ['action' => 'enable'])->json('data.portal_link');
        $this->assertNotSame($link, $again);
        $ace->forceFill(['active' => false])->save();
        $this->signedOut();
        $this->getJson('/api/v1/public'.str_replace('/vendor-portal/', '/vendor-portal/', $again))->assertNotFound();
        $this->as($buyer);
        $this->postJson("/api/v1/vendors/{$ace->id}/portal", ['action' => 'enable'])->assertConflict();
        $this->assertNotNull($draft);
    }
}
