<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\User;
use App\Support\Auth\Totp;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class TwoFactorSignInTest extends TestCase
{
    use RefreshDatabase;

    private function signIn(User $user): string
    {
        $this->app['auth']->forgetGuards();
        $token = $user->createToken('t')->plainTextToken;
        $this->withToken($token);

        return $token;
    }

    /** Turns two-step sign-in on through the API and returns [secret, recovery codes]. */
    private function enable(User $user): array
    {
        $this->signIn($user);
        $secret = $this->postJson('/api/v1/auth/two-factor', ['current_password' => 'password'])->assertOk()->json('data.secret');
        $codes = $this->postJson('/api/v1/auth/two-factor/confirm', ['code' => Totp::code($secret, Totp::currentStep())])->assertOk()->json('data.recovery_codes');
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();

        return [$secret, $codes];
    }

    private function challenge(string $email = 'crew@example.test'): string
    {
        return $this->postJson('/api/v1/auth/login', ['email' => $email, 'password' => 'password', 'area' => 'staff'])
            ->assertOk()->assertJsonPath('two_factor', true)->assertJsonMissingPath('token')->json('challenge');
    }

    public function test_codes_match_the_rfc_6238_reference_values(): void
    {
        $secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
        $this->assertSame('287082', Totp::code($secret, Totp::currentStep(59)));
        $this->assertSame('081804', Totp::code($secret, Totp::currentStep(1111111109)));
        $this->assertSame(Totp::currentStep(59), Totp::verify($secret, '287 082', null, 59));
        $this->assertNull(Totp::verify($secret, '287082', Totp::currentStep(59), 59), 'a used step is refused');
        $this->assertNull(Totp::verify($secret, '000000', null, 59));
        $this->assertStringStartsWith('otpauth://totp/Smart%20Choice%20CRM%3Aa%40b.test?secret=', Totp::uri($secret, 'a@b.test', 'Smart Choice CRM'));
    }

    public function test_staff_turn_it_on_with_their_password_and_a_working_code(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test']);
        $other = $staff->createToken('phone')->plainTextToken;
        $this->signIn($staff);

        $this->postJson('/api/v1/auth/two-factor', ['current_password' => 'wrong'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $secret = $this->postJson('/api/v1/auth/two-factor', ['current_password' => 'password'])->assertOk()
            ->assertJsonPath('data.otpauth_uri', fn (string $uri) => str_contains($uri, 'crew%40example.test'))->json('data.secret');
        $this->assertFalse($staff->fresh()->hasTwoFactor(), 'setup is not active before a code confirms it');
        $this->assertNotSame($secret, $staff->fresh()->getRawOriginal('two_factor_secret'), 'stored encrypted');

        $this->postJson('/api/v1/auth/two-factor/confirm', ['code' => '000000'])->assertUnprocessable()->assertJsonValidationErrors('code');
        $codes = $this->postJson('/api/v1/auth/two-factor/confirm', ['code' => Totp::code($secret, Totp::currentStep())])->assertOk()->json('data.recovery_codes');
        $this->assertCount(8, $codes);
        $this->getJson('/api/v1/auth/me')->assertJsonPath('data.two_factor_enabled', true)->assertJsonMissingPath('data.two_factor_secret');
        $this->assertSame(1, $staff->tokens()->count(), 'sessions opened with only the password are signed out');
        $this->assertNull(PersonalAccessToken::findToken($other));

        $this->postJson('/api/v1/auth/two-factor', ['current_password' => 'password'])->assertConflict();
    }

    public function test_sign_in_needs_a_fresh_code_or_an_unused_recovery_code(): void
    {
        User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test']);
        [$secret, $codes] = $this->enable(User::where('email', 'crew@example.test')->first());
        $this->travel(2)->minutes(); // the setup code's time step is behind us

        $challenge = $this->challenge();
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => '000000'])->assertUnprocessable();
        $code = Totp::code($secret, Totp::currentStep());
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => $code])->assertOk()->assertJsonStructure(['token', 'user']);
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $this->challenge(), 'code' => $code])->assertUnprocessable();

        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $this->challenge(), 'recovery_code' => strtoupper($codes[0])])->assertOk();
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $this->challenge(), 'recovery_code' => $codes[0]])->assertUnprocessable();
        $this->assertCount(7, User::where('email', 'crew@example.test')->first()->two_factor_recovery_codes);
    }

    public function test_challenges_expire_and_cannot_be_forged_or_guessed(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test']);
        [$secret] = $this->enable($staff);

        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => 'not-a-real-challenge', 'code' => '123456'])->assertUnauthorized();

        $challenge = $this->challenge();
        $this->travel(6)->minutes();
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => Totp::code($secret, Totp::currentStep())])->assertUnauthorized()->assertJsonPath('expired', true);

        $challenge = $this->challenge();
        $staff->fresh()->forceFill(['password' => 'a-brand-new-password-1'])->save();
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => Totp::code($secret, Totp::currentStep())])->assertUnauthorized();

        $staff->fresh()->forceFill(['password' => 'password'])->save();
        $challenge = $this->challenge();
        foreach (range(1, 5) as $ignored) {
            $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => '000000'])->assertUnprocessable();
        }
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => Totp::code($secret, Totp::currentStep())])->assertTooManyRequests();
    }

    public function test_turning_it_off_and_administrator_reset(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff, 'email' => 'crew@example.test']);
        $this->enable($staff);

        $this->signIn($staff);
        $this->deleteJson('/api/v1/auth/two-factor', ['current_password' => 'wrong'])->assertUnprocessable();
        $this->deleteJson('/api/v1/staff-members/'.$admin->id.'/two-factor')->assertForbidden();
        $this->deleteJson('/api/v1/auth/two-factor', ['current_password' => 'password'])->assertNoContent();
        $this->assertFalse($staff->fresh()->hasTwoFactor());

        $this->enable($staff);
        $this->signIn($admin);
        $this->deleteJson('/api/v1/staff-members/'.$admin->id.'/two-factor')->assertConflict();
        $this->deleteJson('/api/v1/staff-members/'.$staff->id.'/two-factor')->assertNoContent();
        $this->assertFalse($staff->fresh()->hasTwoFactor());
        $this->assertSame(0, $staff->tokens()->count());
        $this->postJson('/api/v1/auth/login', ['email' => 'crew@example.test', 'password' => 'password', 'area' => 'staff'])->assertOk()->assertJsonStructure(['token']);
    }

    public function test_customer_contacts_cannot_turn_it_on(): void
    {
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $this->signIn($customer);
        $this->postJson('/api/v1/auth/two-factor', ['current_password' => 'password'])->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertJsonPath('data.two_factor_enabled', false);
    }
}
