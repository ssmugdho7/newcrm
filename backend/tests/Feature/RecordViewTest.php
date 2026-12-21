<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\RecordView;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RecordViewTest extends TestCase
{
    use RefreshDatabase;

    private function invoice(User $author, CustomerAccount $account, string $status = 'published'): SalesDocument
    {
        $document = new SalesDocument;
        $document->forceFill([
            'number' => 'INV-'.Str::random(6), 'kind' => 'invoice', 'status' => $status, 'title' => 'Roof repair', 'customer_account_id' => $account->id,
            'created_by' => $author->id, 'items' => [], 'subtotal_cents' => 1000, 'total_cents' => 1000, 'public_hash' => Str::random(32),
        ])->save();

        return $document;
    }

    public function test_a_customer_opening_a_link_is_recorded_once_an_hour_and_the_author_is_told(): void
    {
        $author = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $invoice = $this->invoice($author, CustomerAccount::factory()->create());
        $path = "/api/v1/public/record-views/invoice/{$invoice->id}/{$invoice->public_hash}";

        $this->postJson($path)->assertNoContent();
        $this->postJson($path)->assertNoContent();
        $this->assertSame(1, RecordView::count());
        $notice = CrmNotification::sole();
        $this->assertSame([$author->id, 'record.viewed', "The customer opened invoice {$invoice->number}", "/admin/sales/{$invoice->id}"], [$notice->user_id, $notice->kind, $notice->title, $notice->url]);

        $this->travel(61)->minutes();
        $this->postJson($path)->assertNoContent();
        $this->assertSame(2, RecordView::count());

        $this->postJson("/api/v1/public/record-views/invoice/{$invoice->id}/".Str::random(32))->assertNotFound();
        $this->postJson("/api/v1/public/record-views/estimate/{$invoice->id}/{$invoice->public_hash}")->assertNotFound();
        $draft = $this->invoice($author, CustomerAccount::factory()->create(), 'draft');
        $this->postJson("/api/v1/public/record-views/invoice/{$draft->id}/{$draft->public_hash}")->assertNotFound();
        $this->assertSame(2, RecordView::count());
    }

    public function test_an_author_who_lost_sales_access_is_not_told(): void
    {
        $author = User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]);
        $invoice = $this->invoice($author, CustomerAccount::factory()->create());
        $this->postJson("/api/v1/public/record-views/invoice/{$invoice->id}/{$invoice->public_hash}")->assertNoContent();
        $this->assertSame([1, 0], [RecordView::count(), CrmNotification::count()]);
    }

    public function test_portal_views_are_scoped_to_the_account_and_the_contacts_rights(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'name' => 'Pat Lee', 'portal_permissions' => [PortalPermissions::INVOICES]]);
        $mine = $this->invoice($admin, $account);
        $other = $this->invoice($admin, CustomerAccount::factory()->create());
        $proposal = new Agreement;
        $proposal->forceFill(['kind' => 'proposal', 'number' => 'PRO-1', 'status' => 'sent', 'title' => 'Kitchen', 'content' => 'Work', 'customer_account_id' => $account->id, 'created_by' => $admin->id])->save();

        Sanctum::actingAs($contact);
        $this->postJson("/api/v1/portal/record-views/invoice/{$mine->id}")->assertNoContent();
        $this->postJson("/api/v1/portal/record-views/invoice/{$other->id}")->assertNotFound();
        $this->postJson("/api/v1/portal/record-views/proposal/{$proposal->id}")->assertForbidden();
        $this->getJson("/api/v1/record-views?record_type=invoice&record_id={$mine->id}")->assertForbidden();

        // A proposal opened from its link counts too.
        $this->postJson("/api/v1/public/record-views/proposal/{$proposal->id}/{$proposal->public_hash}")->assertNoContent();

        Sanctum::actingAs($admin);
        $this->getJson("/api/v1/record-views?record_type=invoice&record_id={$mine->id}")->assertOk()
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.by', 'Pat Lee')->assertJsonPath('data.0.via', 'portal');
        $this->getJson("/api/v1/record-views?record_type=proposal&record_id={$proposal->id}")->assertOk()->assertJsonPath('data.0.via', 'link');
        $this->getJson("/api/v1/record-views?record_type=estimate&record_id={$mine->id}")->assertNotFound();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]));
        $this->getJson("/api/v1/record-views?record_type=invoice&record_id={$mine->id}")->assertForbidden();
    }
}
