<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SupportPredefinedReply;
use App\Models\User;
use App\Support\SafeHtml;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SupportPredefinedReplyTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function reply(string $name, string $message): SupportPredefinedReply
    {
        return SupportPredefinedReply::query()->create(['name' => $name, 'message' => $message]);
    }

    public function test_staff_search_saved_replies_and_only_administrators_change_them(): void
    {
        $review = $this->reply('Kindly leave us a Google review', 'Thanks for choosing us.');
        $this->reply('Weather cancellation', 'Rain is expected, so we will move your visit. A review of the forecast follows.');
        $this->reply('HOA approval', 'Your HOA needs to approve the panels.');
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        $this->as($customer);
        $this->getJson('/api/v1/support/predefined-replies')->assertForbidden();
        $this->getJson("/api/v1/support/predefined-replies/{$review->id}")->assertForbidden();

        $this->as($staff);
        $this->getJson('/api/v1/support/predefined-replies')->assertOk()->assertJsonPath('meta.total', 3)->assertJsonPath('can_manage', false)
            ->assertJsonPath('data.0.name', 'HOA approval');
        // Every word must match; replies whose name matches come first.
        $found = $this->getJson('/api/v1/support/predefined-replies?q=review')->assertOk()->json('data');
        $this->assertSame(['Kindly leave us a Google review', 'Weather cancellation'], array_column($found, 'name'));
        $this->getJson('/api/v1/support/predefined-replies?q=review+forecast')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/support/predefined-replies?q=100%25')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/support/predefined-replies/{$review->id}")->assertOk()->assertJsonPath('data.message', 'Thanks for choosing us.');
        $this->postJson('/api/v1/support/predefined-replies', ['name' => 'X', 'message' => 'Y'])->assertForbidden();
        $this->patchJson("/api/v1/support/predefined-replies/{$review->id}", ['name' => 'X', 'message' => 'Y'])->assertForbidden();
        $this->deleteJson("/api/v1/support/predefined-replies/{$review->id}", ['confirmation' => 'DELETE'])->assertForbidden();

        $this->as($admin);
        $this->postJson('/api/v1/support/predefined-replies', ['name' => 'Too long', 'message' => str_repeat('a', 10001)])->assertUnprocessable()->assertJsonValidationErrors('message');
        $id = $this->postJson('/api/v1/support/predefined-replies', ['name' => ' Parts delayed ', 'message' => "Hello,\r\nThe part is late.\r\n"])
            ->assertCreated()->assertJsonPath('data.name', 'Parts delayed')->assertJsonPath('data.message', "Hello,\nThe part is late.")->json('data.id');
        $this->patchJson("/api/v1/support/predefined-replies/{$id}", ['name' => 'Parts delayed', 'message' => 'The part arrives Friday.'])->assertOk();
        $this->getJson('/api/v1/support/predefined-replies')->assertJsonPath('can_manage', true)->assertJsonPath('meta.total', 4);
        $this->deleteJson("/api/v1/support/predefined-replies/{$id}")->assertUnprocessable();
        $this->deleteJson("/api/v1/support/predefined-replies/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseMissing('support_predefined_replies', ['id' => $id]);
    }

    public function test_html_becomes_readable_plain_text(): void
    {
        $html = "<p style=\"text-align:justify\">Hello&nbsp;there,</p>\n<p>Please <a href=\"https://g.page/r/abc\">leave a review</a>.<br>Thanks <a href=\"javascript:x()\">here</a></p><ul><li>One</li><li>Two</li></ul><script>x()</script><p><strong style=\"color:red\">[date]</strong> &amp; more</p>";

        $this->assertSame("Hello there,\n\nPlease leave a review (https://g.page/r/abc).\nThanks here\n\n• One\n• Two\n\n[date] & more", SafeHtml::lines($html));
    }
}
