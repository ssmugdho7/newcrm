<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Http\Controllers\Api\V1\GoogleSignInController;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GoogleSignInTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.google.client_id' => 'client-123.apps.googleusercontent.com', 'services.google.client_secret' => 'test-secret', 'crm.frontend_url' => 'https://crm.example.test']);
    }

    private array $profile = [];

    private bool $tokenOk = true;

    /** Fakes Google's token and profile endpoints; later calls change what they answer. */
    private function google(array $profile, bool $tokenOk = true): void
    {
        $this->profile = $profile;
        $this->tokenOk = $tokenOk;
        Http::preventStrayRequests();
        Http::fake(fn (HttpRequest $request) => match ($request->url()) {
            GoogleSignInController::TOKEN_URL => $this->tokenOk ? Http::response(['access_token' => 'ya29.token']) : Http::response(['error' => 'invalid_grant'], 400),
            GoogleSignInController::USERINFO_URL => Http::response($this->profile),
            default => Http::response('', 404),
        });
    }

    private function signIn(string $area = 'staff', array $extra = [])
    {
        return $this->postJson('/api/v1/auth/google', $extra + [
            'code' => '4/abc', 'code_verifier' => str_repeat('v', 64), 'redirect_uri' => 'https://crm.example.test/auth/google/callback', 'area' => $area,
        ]);
    }

    public function test_an_existing_staff_member_signs_in_and_the_google_account_is_remembered(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test']);
        $this->google(['sub' => 'g-1', 'email' => 'Crew@Example.test', 'email_verified' => true]);

        $this->signIn()->assertOk()->assertJsonStructure(['token', 'user'])->assertJsonPath('user.email', 'crew@example.test');
        $this->assertSame('g-1', $staff->fresh()->google_sub);
        Http::assertSent(fn (HttpRequest $request) => $request->url() === GoogleSignInController::TOKEN_URL
            && $request['client_secret'] === 'test-secret' && $request['code_verifier'] === str_repeat('v', 64)
            && $request['redirect_uri'] === 'https://crm.example.test/auth/google/callback');
    }

    public function test_google_never_creates_accounts_or_crosses_workspaces(): void
    {
        $customer = User::factory()->create(['role' => UserRole::Customer, 'email' => 'hana@example.test', 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        User::factory()->create(['role' => UserRole::Staff, 'email' => 'gone@example.test', 'disabled_at' => now()]);

        $this->google(['sub' => 'g-2', 'email' => 'stranger@example.test', 'email_verified' => true]);
        $this->signIn()->assertUnauthorized()->assertJsonPath('reason', 'no_account');
        $this->assertSame(1, User::where('role', 'staff')->count());

        $this->google(['sub' => 'g-3', 'email' => 'hana@example.test', 'email_verified' => true]);
        $this->signIn('staff')->assertUnauthorized();
        $this->signIn('customer')->assertOk();
        $this->assertSame('g-3', $customer->fresh()->google_sub);

        $this->google(['sub' => 'g-4', 'email' => 'gone@example.test', 'email_verified' => true]);
        $this->signIn()->assertUnauthorized();
    }

    public function test_unverified_emails_bad_codes_and_foreign_redirects_are_refused(): void
    {
        User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test']);

        $this->google(['sub' => 'g-1', 'email' => 'crew@example.test', 'email_verified' => false]);
        $this->signIn()->assertUnauthorized();

        $this->google(['sub' => 'g-1', 'email' => 'crew@example.test', 'email_verified' => true], tokenOk: false);
        $this->signIn()->assertUnauthorized()->assertJsonPath('reason', 'failed');

        $this->signIn('staff', ['redirect_uri' => 'https://evil.example/auth/google/callback'])->assertUnprocessable()->assertJsonValidationErrors('redirect_uri');
    }

    public function test_a_linked_user_is_found_by_google_id_and_a_different_google_account_cannot_take_over(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test', 'google_sub' => 'g-1']);

        // Someone else's Google account now uses the same email address.
        $this->google(['sub' => 'g-9', 'email' => 'crew@example.test', 'email_verified' => true]);
        $this->signIn()->assertUnauthorized();

        // The linked Google account still works after its email changed.
        $this->google(['sub' => 'g-1', 'email' => 'new-address@example.test', 'email_verified' => true]);
        $this->signIn()->assertOk()->assertJsonPath('user.id', $staff->id);
    }

    public function test_two_step_staff_still_owe_a_code_and_it_is_off_until_configured(): void
    {
        User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test', 'two_factor_secret' => 'JBSWY3DPEHPK3PXP', 'two_factor_confirmed_at' => now()]);
        $this->google(['sub' => 'g-1', 'email' => 'crew@example.test', 'email_verified' => true]);
        $this->signIn()->assertOk()->assertJsonPath('two_factor', true)->assertJsonMissingPath('token');

        config(['services.google.client_secret' => '']);
        $this->signIn()->assertStatus(503);
    }
}
