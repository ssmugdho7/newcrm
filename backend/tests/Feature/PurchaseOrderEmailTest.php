<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use App\Models\Vendor;
use App\Notifications\PurchaseOrderMail;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class PurchaseOrderEmailTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_an_emailed_order_gets_a_private_link_where_the_vendor_confirms_receipt_once(): void
    {
        Notification::fake();
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $reader = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $vendor = new Vendor;
        $vendor->forceFill(['type' => 'supplier', 'name' => 'ABC Supply', 'email' => 'orders@abc.test', 'active' => true, 'created_by' => $buyer->id])->save();

        $this->as($buyer);
        $id = $this->postJson('/api/v1/purchase-orders', ['vendor_id' => $vendor->id, 'title' => 'Shingles', 'notes' => 'Internal: they owe us a credit',
            'items' => [['description' => 'Bundle', 'quantity' => 10, 'unit_cents' => 3000]]])->json('data.id');
        $this->postJson("/api/v1/purchase-orders/{$id}/email", ['revision' => 1, 'to' => 'not-an-email'])->assertUnprocessable()->assertJsonValidationErrors('to');
        $this->postJson("/api/v1/purchase-orders/{$id}/email", ['revision' => 9, 'to' => 'orders@abc.test'])->assertConflict();

        $this->as($reader);
        $this->postJson("/api/v1/purchase-orders/{$id}/email", ['revision' => 1, 'to' => 'orders@abc.test'])->assertForbidden();

        $this->as($buyer);
        $link = $this->postJson("/api/v1/purchase-orders/{$id}/email", ['revision' => 1, 'to' => 'Orders@ABC.test', 'message' => 'Deliver to the back gate.'])
            ->assertOk()->assertJsonPath('data.revision', 2)->json('data.vendor_link');
        $this->assertMatchesRegularExpression('#^/purchase-order/'.$id.'/[A-Za-z0-9]{40}$#', $link);
        Notification::assertSentOnDemand(PurchaseOrderMail::class, fn ($mail, $channels, AnonymousNotifiable $to) => $to->routes['mail'] === ['orders@abc.test' => 'ABC Supply']);
        $this->getJson("/api/v1/purchase-orders/{$id}")->assertJsonPath('data.status', 'sent')->assertJsonPath('data.sent_to', 'orders@abc.test')
            ->assertJsonPath('data.vendor_link', $link)->assertJsonMissingPath('data.public_hash');
        // Emailing again keeps the same link.
        $this->assertSame($link, $this->postJson("/api/v1/purchase-orders/{$id}/email", ['revision' => 2, 'to' => 'orders@abc.test'])->json('data.vendor_link'));

        [, , $order, $hash] = explode('/', $link);
        $this->app['auth']->forgetGuards();
        $this->withToken('');
        $public = $this->getJson("/api/v1/public/purchase-orders/{$order}/{$hash}")->assertOk()
            ->assertJsonPath('data.items.0.description', 'Bundle')->assertJsonPath('data.total_cents', 30000)->assertJsonPath('data.vendor', 'ABC Supply')->json('data');
        $this->assertArrayNotHasKey('notes', $public);
        $this->assertStringNotContainsString('credit', json_encode($public));
        $this->assertStringNotContainsString($buyer->name, json_encode($public));
        $this->getJson("/api/v1/public/purchase-orders/{$order}/".str_repeat('a', 40))->assertNotFound();
        $this->postJson("/api/v1/public/purchase-orders/{$order}/{$hash}/confirm", [])->assertUnprocessable();
        $this->postJson("/api/v1/public/purchase-orders/{$order}/{$hash}/confirm", ['name' => 'Dee at ABC'])->assertOk()->assertJsonPath('data.receipt_confirmed_by', 'Dee at ABC');
        $this->postJson("/api/v1/public/purchase-orders/{$order}/{$hash}/confirm", ['name' => 'Again'])->assertConflict();
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $buyer->id, 'kind' => 'purchase_order']);

        // Cancelling the order ends the link.
        $this->as($buyer);
        $this->getJson("/api/v1/purchase-orders/{$id}")->assertJsonPath('data.receipt_confirmed_by', 'Dee at ABC');
        $this->postJson("/api/v1/purchase-orders/{$id}/transition", ['revision' => 3, 'action' => 'cancel'])->assertOk();
        $this->postJson("/api/v1/purchase-orders/{$id}/email", ['revision' => 4, 'to' => 'orders@abc.test'])->assertConflict();
        $this->app['auth']->forgetGuards();
        $this->withToken('');
        $this->getJson("/api/v1/public/purchase-orders/{$order}/{$hash}")->assertNotFound();
    }
}
