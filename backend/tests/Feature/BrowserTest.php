<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Http\Controllers\Api\V1\GoogleSignInController;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\Lead;
use App\Models\User;
use App\Support\Auth\Totp;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

/** What a browser meets outside /api: the pages, files, and a session no script can read. */
class BrowserTest extends TestCase
{
    use RefreshDatabase;

    /** @var array<string, string> what this browser keeps */
    private array $cookies = [];

    private string $built;

    protected function setUp(): void
    {
        parent::setUp();
        $this->built = sys_get_temp_dir().'/crm-screens-'.getmypid();
        File::ensureDirectoryExists($this->built);
        File::put($this->built.'/index.html', '<!doctype html><html lang="en"><head><title>CRM</title><script type="module" src="/frontend/assets/index-1.js"></script></head><body><div id="crm"></div></body></html>');
        File::put($this->built.'/pages.json', json_encode(['files' => ['/frontend/a.js', '/frontend/b.js'], 'pages' => [
            ['path' => '^/$', 'files' => []], ['path' => '^/admin$', 'files' => [0, 1]], ['path' => '^/admin/sign-in$', 'files' => [0]], ['path' => '^/portal$', 'files' => [1]],
            ['path' => '^/invoice/([^/]+)/([^/]+)$', 'files' => [0]], ['path' => '^/portal/documents$', 'files' => []], ['path' => '^/forms/booking$', 'files' => []],
        ]]));
        config(['crm.frontend_build' => $this->built]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->built);
        parent::tearDown();
    }

    /** One request of the browser, with its cookies; new ones are kept. */
    private function browse(string $method, string $uri, array $data = [], ?string $as = null): TestResponse
    {
        $this->app['auth']->forgetGuards();
        $server = $as === null ? ['HTTP_ACCEPT' => 'text/html'] : ['HTTP_ACCEPT' => 'application/json', 'HTTP_X_CRM_BROWSER' => $as];
        $response = $this->call($method, $uri, $data, $this->cookies, [], $server);
        foreach ($response->headers->getCookies() as $cookie) {
            if ($cookie->isCleared()) {
                unset($this->cookies[$cookie->getName()]);
            } else {
                $this->cookies[$cookie->getName()] = (string) $cookie->getValue();
            }
        }

        return $response;
    }

    private function signIn(User $user, string $area = 'staff'): TestResponse
    {
        return $this->browse('POST', '/api/v1/auth/login', ['email' => $user->email, 'password' => 'password', 'area' => $area], 'guest')->assertOk();
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin, 'email' => 'boss@example.test']);
    }

    public function test_signing_in_keeps_the_session_in_a_cookie_no_script_can_read(): void
    {
        $response = $this->signIn($this->admin())->assertJsonPath('user.email', 'boss@example.test')->assertJsonMissingPath('token');
        $session = collect($response->headers->getCookies())->first(fn ($cookie) => $cookie->getName() === 'smart_choice_session');
        $this->assertTrue($session->isHttpOnly());
        $this->assertSame('lax', $session->getSameSite());
        $this->assertStringNotContainsString($session->getValue(), $response->getContent());
        $this->assertSame('1', $this->cookies['smart_choice_signed_in']);

        $this->browse('GET', '/api/v1/auth/me', as: 'session')->assertOk()->assertJsonPath('data.email', 'boss@example.test');
        $this->browse('GET', '/api/v1/auth/me', as: 'guest')->assertUnauthorized();

        $this->browse('POST', '/api/v1/auth/logout', as: 'session')->assertNoContent();
        $this->assertSame([], $this->cookies);
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_the_cookie_alone_changes_nothing_so_another_site_cannot_use_it(): void
    {
        $this->signIn($this->admin());
        $this->browse('GET', '/api/v1/auth/me')->assertUnauthorized();
        $this->browse('POST', '/api/v1/leads', ['name' => 'From another site'])->assertUnauthorized();
        $this->browse('GET', '/api/v1/auth/me', as: 'something')->assertUnauthorized();
        $this->assertSame(0, Lead::count());
        // And no other site gets permission to send the header.
        $asked = $this->call('OPTIONS', '/api/v1/leads', server: ['HTTP_ORIGIN' => 'https://other.example.test', 'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST', 'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'x-crm-browser']);
        $this->assertNull($asked->headers->get('Access-Control-Allow-Origin'));
    }

    public function test_programs_with_their_own_token_work_as_before(): void
    {
        $this->admin();
        $token = $this->postJson('/api/v1/auth/login', ['email' => 'boss@example.test', 'password' => 'password', 'area' => 'staff'])->assertOk()->assertCookieMissing('smart_choice_session')->json('token');
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/v1/auth/me')->assertOk();
    }

    public function test_a_new_sign_in_ends_the_one_before(): void
    {
        $admin = $this->admin();
        $this->signIn($admin);
        $first = $this->cookies['smart_choice_session'];
        $this->signIn($admin);
        $this->assertNotSame($first, $this->cookies['smart_choice_session']);
        $this->assertNull(PersonalAccessToken::findToken($first));
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_the_code_step_waits_in_a_cookie(): void
    {
        $secret = Totp::generateSecret();
        $user = $this->admin();
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => now()])->save();

        $this->signIn($user)->assertJsonPath('two_factor', true)->assertJsonMissingPath('challenge');
        $this->assertArrayNotHasKey('smart_choice_session', $this->cookies);
        $this->browse('POST', '/api/v1/auth/two-factor-challenge', ['code' => '000000'], 'guest')->assertUnprocessable();
        $this->browse('POST', '/api/v1/auth/two-factor-challenge', ['code' => Totp::code($secret, Totp::currentStep())], 'guest')->assertOk()->assertJsonMissingPath('token');
        $this->assertSame(['smart_choice_session', 'smart_choice_signed_in'], collect($this->cookies)->keys()->sort()->values()->all());

        $this->cookies = [];
        $this->signIn($user);
        $this->browse('DELETE', '/api/v1/auth/two-factor-challenge', as: 'guest')->assertNoContent();
        $this->assertSame([], $this->cookies);
        $this->browse('POST', '/api/v1/auth/two-factor-challenge', ['code' => '000000'], 'guest')->assertUnprocessable();
    }

    public function test_an_administrator_looks_at_the_portal_and_gets_their_own_session_back(): void
    {
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'email' => 'home@example.test']);
        $this->signIn($this->admin());
        $own = $this->cookies['smart_choice_session'];

        $this->browse('POST', "/api/v1/customers/{$account->id}/contacts/{$contact->id}/visit", as: 'session')->assertOk()->assertJsonMissingPath('data.token');
        $visit = $this->cookies['smart_choice_session'];
        $this->assertNotSame($own, $visit);
        $this->browse('GET', '/api/v1/auth/me', as: 'session')->assertJsonPath('data.email', 'home@example.test');

        $this->browse('GET', '/portal-visit/end')->assertRedirect("/admin/customers/{$account->id}");
        $this->assertSame($own, $this->cookies['smart_choice_session']);
        $this->assertNull(PersonalAccessToken::findToken($visit), 'the look at the portal is over for good');
        $this->browse('GET', '/api/v1/auth/me', as: 'session')->assertJsonPath('data.email', 'boss@example.test');
        $this->assertArrayNotHasKey('smart_choice_visiting', $this->cookies);

        // Without one, nothing is given back, and a made-up way back is not followed.
        $this->browse('GET', '/portal-visit/end')->assertRedirect('/admin/sign-in');
        $this->cookies = ['smart_choice_visit' => json_encode(['token' => $own, 'back' => 'https://other.example.test/'])];
        $this->browse('GET', '/portal-visit/end')->assertRedirect('/admin');
    }

    public function test_google_sends_people_back_signed_in(): void
    {
        config(['services.google.client_id' => 'client-123', 'services.google.client_secret' => 'test-secret', 'crm.frontend_url' => 'https://crm.example.test']);
        $this->admin();
        Http::preventStrayRequests();
        Http::fake([
            GoogleSignInController::TOKEN_URL => Http::response(['access_token' => 'ya29']),
            GoogleSignInController::USERINFO_URL => Http::response(['sub' => 'g-1', 'email' => 'boss@example.test', 'email_verified' => true]),
        ]);

        $start = $this->browse('GET', '/auth/google/start?area=staff')->assertStatus(307);
        parse_str(parse_url($start->headers->get('Location'), PHP_URL_QUERY), $sent);
        $waiting = json_decode($this->cookies['smart_choice_google'], true);
        $this->assertSame(rtrim(strtr(base64_encode(hash('sha256', $waiting['verifier'], true)), '+/', '-_'), '='), $sent['code_challenge']);
        $this->assertSame('https://crm.example.test/auth/google/callback', $sent['redirect_uri']);

        $before = $this->cookies;
        $this->browse('GET', '/auth/google/callback?code=abc&state=wrong')->assertRedirect('/admin/sign-in?google=failed');
        Http::assertNothingSent();
        $this->cookies = $before;
        $this->browse('GET', '/auth/google/callback?code=abc&state='.$sent['state'])->assertRedirect('/admin');
        $this->assertArrayNotHasKey('smart_choice_google', $this->cookies);
        $this->browse('GET', '/api/v1/auth/me', as: 'session')->assertJsonPath('data.email', 'boss@example.test');

        // "Keep me signed in for 30 days" was ticked before the button was pressed.
        parse_str(parse_url($this->browse('GET', '/auth/google/start?area=staff&remember=1')->headers->get('Location'), PHP_URL_QUERY), $sent);
        $back = $this->browse('GET', '/auth/google/callback?code=abc&state='.$sent['state'])->assertRedirect('/admin');
        $this->assertEqualsWithDelta(now()->addDays(30)->timestamp, $back->getCookie('smart_choice_session', false)->getExpiresTime(), 60);

        // Google is not set up: back to the sign-in page.
        config(['services.google.client_id' => '', 'services.google.client_secret' => '']);
        $this->browse('GET', '/auth/google/start?area=customer')->assertRedirect('/sign-in');
    }

    public function test_a_page_brings_its_files_and_the_first_answers(): void
    {
        $page = $this->browse('GET', '/admin/sign-in')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Robots-Tag', 'noindex, nofollow');
        $this->assertStringContainsString('<link rel="modulepreload" href="/frontend/a.js">', $page->getContent());
        $this->assertStringNotContainsString('/frontend/b.js', $page->getContent());
        $this->assertSame(['/public/appearance', '/public/google-sign-in', '/public/customer-signup'], array_keys($this->answersIn($page)));

        $this->signIn($this->admin());
        $answers = $this->answersIn($this->browse('GET', '/admin')->assertOk());
        $this->assertSame('boss@example.test', $answers['/auth/me']['data']['email']);
        $this->assertArrayHasKey('/addons/navigation', $answers);
        $this->assertStringNotContainsString($this->cookies['smart_choice_session'], $this->browse('GET', '/admin')->getContent());
        $this->browse('GET', '/admin/no-such-page')->assertNotFound();
    }

    public function test_a_name_cannot_end_the_script_element_the_answers_are_in(): void
    {
        $admin = $this->admin();
        $admin->forceFill(['name' => '</script><script>alert(1)</script>'])->save();
        $this->signIn($admin);
        $page = $this->browse('GET', '/admin');
        $this->assertStringNotContainsString('<script>alert(1)', $page->getContent());
        $this->assertSame('</script><script>alert(1)</script>', $this->answersIn($page)['/auth/me']['data']['name']);
    }

    public function test_a_session_that_ran_out_is_forgotten_and_an_old_one_is_kept(): void
    {
        $token = $this->admin()->createToken('crm-web', ['*'], now()->addHour())->plainTextToken;
        // Signed in before the pages moved to this server: only the session cookie is there.
        $this->cookies = ['smart_choice_session' => $token];
        $this->browse('GET', '/admin')->assertOk();
        $this->assertSame('1', $this->cookies['smart_choice_signed_in']);

        $this->travel(2)->hours();
        $this->browse('GET', '/admin')->assertOk();
        $this->assertSame([], $this->cookies);
    }

    public function test_a_wrong_document_link_is_a_404(): void
    {
        $this->browse('GET', '/invoice/1/'.str_repeat('x', 32))->assertNotFound();
        $this->browse('GET', '/api/v1/no-such-thing', as: 'session')->assertNotFound()->assertHeader('Content-Type', 'application/json');
        $this->browse('GET', '/frontend/assets/gone.js')->assertNotFound();
    }

    public function test_every_page_has_the_rules_it_needs_and_no_more(): void
    {
        $rules = fn (string $path) => $this->browse('GET', $path)->headers;
        $plain = $rules('/');
        $this->assertStringContainsString("script-src 'self';", $plain->get('Content-Security-Policy'));
        $this->assertStringContainsString("frame-ancestors 'none'", $plain->get('Content-Security-Policy'));
        $this->assertSame('DENY', $plain->get('X-Frame-Options'));
        $this->assertStringContainsString('microphone=()', $plain->get('Permissions-Policy'));
        $this->assertNull($plain->get('Strict-Transport-Security'));

        $this->assertStringContainsString('microphone=(self)', $rules('/admin/sign-in')->get('Permissions-Policy'));
        $this->assertStringContainsString('wss://*.twilio.com', $rules('/admin')->get('Content-Security-Policy'));
        $this->assertStringContainsString('https://web.squarecdn.com', $rules('/portal/documents')->get('Content-Security-Policy'));
        $this->assertStringNotContainsString('squarecdn', $rules('/portal')->get('Content-Security-Policy'));
        $this->assertStringContainsString('frame-ancestors *', $rules('/forms/booking')->get('Content-Security-Policy'));
        $this->assertNull($rules('/forms/booking')->get('X-Frame-Options'));
        $this->assertNotNull($this->call('GET', 'https://localhost/')->headers->get('Strict-Transport-Security'));
    }

    public function test_addresses_of_the_old_crm_lead_to_their_new_pages(): void
    {
        $this->browse('GET', '/appointly/public-booking?ref=mail')->assertStatus(307)->assertRedirect('/forms/booking?ref=mail');
        $this->browse('GET', '/appointly/appointment/abc123')->assertRedirect('/booking/abc123');
        $this->browse('GET', '/admin/contracts/contract/12')->assertRedirect('/admin/contracts');
        $this->browse('GET', '/products/client/view/4')->assertRedirect('/store');
        // Only ever to a page here.
        $this->browse('GET', '/appointly/appointment/%2F%2Fother.example.test')->assertNotFound();
    }

    public function test_files_are_saved_for_those_who_may_have_them(): void
    {
        Storage::fake('local');
        $account = CustomerAccount::factory()->create();
        $owner = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $this->signIn($owner, 'customer');
        $this->call('POST', '/api/v1/files', [], $this->cookies, ['file' => UploadedFile::fake()->createWithContent('permits.txt', 'Permit 42')], ['HTTP_X_CRM_BROWSER' => 'session', 'HTTP_ACCEPT' => 'application/json'])->assertCreated();
        $address = '/file-download/'.CustomerFile::sole()->id;

        $file = $this->browse('GET', $address)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Cache-Control', 'no-store, private')->assertHeader('Content-Type', 'application/octet-stream');
        $this->assertStringStartsWith('attachment;', $file->headers->get('Content-Disposition'));
        $this->assertSame('Permit 42', $file->streamedContent());

        $this->cookies = [];
        $refused = $this->browse('GET', $address)->assertUnauthorized();
        $this->assertSame('Sign in to open this file.', $refused->getContent());
        $this->signIn($this->admin());
        $this->browse('GET', '/file-download/99999')->assertNotFound()->assertSee('This file is unavailable.');
    }

    public function test_lists_are_exported_with_the_chosen_rows(): void
    {
        $this->signIn($this->admin());
        [$first, $second, $third] = Lead::factory()->count(3)->sequence(['name' => 'Ann Roof'], ['name' => 'Ben Deck'], ['name' => 'Cy Porch'])->create()->all();
        $list = $this->browse('GET', "/lead-export?ids={$first->id},{$third->id},x")->assertOk()->assertHeader('Content-Type', 'text/csv; charset=utf-8');
        $this->assertStringStartsWith('attachment;', $list->headers->get('Content-Disposition'));
        $this->assertStringContainsString('Ann Roof', $list->getContent());
        $this->assertStringContainsString('Cy Porch', $list->getContent());
        $this->assertStringNotContainsString('Ben Deck', $list->getContent());
        $this->browse('GET', '/accounting-export/no-such-book')->assertNotFound();
        $this->assertNotNull($second);
    }

    /** @return array<string, mixed> */
    private function answersIn(TestResponse $page): array
    {
        $this->assertSame(1, preg_match('#<script type="application/json" id="crm-start" data-known="[^"]*">(.*?)</script>#s', $page->getContent(), $match));

        return json_decode($match[1], true, flags: JSON_THROW_ON_ERROR);
    }
}
