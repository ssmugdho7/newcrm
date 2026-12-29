<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\Todo;
use App\Models\User;
use App\Support\ModuleLock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

/** Several reads in one request, what a save brings along, and the answers a page comes with. */
class ReadTogetherTest extends TestCase
{
    use RefreshDatabase;

    /** @var array<string, string> */
    private array $cookies = [];

    /** One request of a browser that is signed in, or not. */
    private function browse(string $method, string $uri, array $data = [], array $headers = [], string $as = 'session'): TestResponse
    {
        $this->app['auth']->forgetGuards();
        $server = ['HTTP_ACCEPT' => 'application/json', 'HTTP_X_CRM_BROWSER' => $as, 'CONTENT_TYPE' => 'application/json'];
        foreach ($headers as $name => $value) {
            $server['HTTP_'.strtoupper(strtr($name, '-', '_'))] = $value;
        }

        return $method === 'GET'
            ? $this->call('GET', $uri, $data, $this->cookies, [], $server)
            : $this->call($method, $uri, [], $this->cookies, [], $server, (string) json_encode($data));
    }

    private function signIn(array $of = ['role' => UserRole::Admin]): User
    {
        $user = User::factory()->create($of);
        $this->cookies = ['smart_choice_session' => $user->createToken('crm')->plainTextToken, 'smart_choice_signed_in' => '1'];

        return $user;
    }

    private function together(array $paths, string $as = 'session'): TestResponse
    {
        return $this->browse('GET', '/api/v1/together?'.http_build_query(['r' => $paths]), as: $as);
    }

    private function save(string $method, string $path, array $data, mixed $reads): TestResponse
    {
        return $this->browse($method, '/api/v1'.$path, $data, ['X-Read-Along' => is_string($reads) ? $reads : (string) json_encode($reads)]);
    }

    public function test_every_read_is_the_same_together_as_alone(): void
    {
        $this->freezeSecond();
        $this->signIn();
        foreach (ModuleLock::MODULES as $module) {
            ModuleLock::open($module);
        }
        $lead = Lead::factory()->create();
        $customer = CustomerAccount::factory()->create();
        $paths = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => in_array('GET', $route->methods(), true) && str_starts_with($route->uri(), 'api/v1/') && ! str_contains($route->uri(), '{'))
            ->map(fn ($route) => substr($route->uri(), strlen('api/v1')))->reject(fn (string $path) => $path === '/together')
            ->push("/leads/{$lead->id}", "/leads/{$lead->id}/notes", "/customers/{$customer->id}/overview", '/leads?search=&page=1', '/leads?search=%20nobody%20', '/leads/999999', '/no-such-page')->values();
        $this->assertGreaterThan(120, $paths->count());

        $same = 0;
        foreach ($paths->chunk(12) as $some) {
            $some = $some->values()->all();
            $parts = $this->together($some)->assertOk()->json('r');
            $this->assertCount(count($some), $parts);
            foreach ($some as $i => $path) {
                $alone = $this->browse('GET', '/api/v1'.$path, as: str_starts_with($path, '/public/') ? 'guest' : 'session');
                if ($parts[$i]['s'] === 0) {
                    $this->assertStringNotContainsString('json', (string) $alone->headers->get('Content-Type'), $path);

                    continue;
                }
                $this->assertSame($alone->status(), $parts[$i]['s'], $path);
                if ($alone->status() === 200) {
                    $this->assertEquals($alone->json(), $parts[$i]['b'], $path);
                    $same++;
                }
            }
        }
        $this->assertGreaterThan(90, $same);
    }

    public function test_every_part_is_checked_on_its_own(): void
    {
        $this->assertSame([401, 401, 200], array_column($this->together(['/auth/me', '/leads', '/public/appearance'], 'guest')->assertOk()->json('r'), 's'));

        $staff = $this->signIn(['role' => UserRole::Staff, 'permissions' => []]);
        $parts = $this->together(['/appearance', '/auth/me', '/public/appearance', '/todos', '/leads/999999', '/auth/login'])->assertOk()->json('r');
        $this->assertSame([403, 200, 200, 200, 404, 405], array_column($parts, 's'));
        $this->assertSame($staff->id, $parts[1]['b']['data']['id']);
        // The cookie counts only together with the header, here too.
        $this->assertSame([401], array_column($this->together(['/auth/me'], 'guest')->json('r'), 's'));

        $staff->forceFill(['disabled_at' => now()])->save();
        $this->assertSame([401, 200], array_column($this->together(['/todos', '/public/appearance'])->json('r'), 's'));
    }

    public function test_a_locked_module_stays_locked(): void
    {
        $this->signIn();
        $this->assertSame([423, 200], array_column($this->together(['/help', '/todos'])->json('r'), 's'));
    }

    public function test_only_reads_and_only_so_many(): void
    {
        $this->signIn();
        $this->together([])->assertUnprocessable();
        $this->together(array_fill(0, 17, '/auth/me'))->assertUnprocessable();
        $this->browse('GET', '/api/v1/together?r=/auth/me')->assertUnprocessable();
        // Itself, other sites, and addresses outside the API are not read.
        $this->assertSame([0, 0, 0, 0], array_column($this->together(['/together?r[]=/auth/me', '//example.test/', 'https://example.test/', 'auth/me'])->json('r'), 's'));
        $this->assertSame([404], array_column($this->together(['/auth/../../../up'])->json('r'), 's'));
        $this->browse('POST', '/api/v1/together')->assertStatus(405);
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_messages_come_in_the_language_of_the_reader(): void
    {
        $this->signIn(['role' => UserRole::Staff, 'permissions' => [], 'locale' => 'es']);
        $part = $this->together(['/public/appearance', '/leads?per_page=nonsense'])->json('r.1');
        $this->assertSame($this->browse('GET', '/api/v1/leads?per_page=nonsense')->json(), $part['b']);
        $this->assertSame('en', app()->getLocale());
    }

    public function test_a_save_brings_what_the_page_reads_again(): void
    {
        $user = $this->signIn();
        $made = $this->save('POST', '/todos', ['body' => 'Order the shingles', 'status' => 'todo'], ['/todos', '/timer', '/todos'])->assertCreated()->assertHeader('X-Read-Along', '2');
        $made->assertJsonPath('status', 201)->assertJsonPath('answer.data.body', 'Order the shingles');
        $this->assertSame(['/todos', '/timer'], array_column($made->json('reads'), 0));
        $this->assertEquals($this->browse('GET', '/api/v1/todos')->json(), $made->json('reads.0.1'));
        $this->assertStringContainsString('Order the shingles', (string) json_encode($made->json('reads.0.1')));

        $gone = $this->save('DELETE', '/todos/'.Todo::query()->sole()->id, ['confirmation' => 'DELETE'], ['/todos'])->assertOk()->assertHeader('X-Read-Along', '1');
        $gone->assertJsonPath('status', 204)->assertJsonPath('answer', null);
        $this->assertStringNotContainsString('Order the shingles', $gone->getContent());

        // Somebody who changes their own name sees the new one.
        $named = $this->save('PATCH', '/staff-members/'.$user->id, ['name' => 'Robin Example'], ['/auth/me'])->assertOk();
        $this->assertSame('Robin Example', $named->json('reads.0.1.data.name'));
        $this->assertEquals($this->browse('GET', '/api/v1/auth/me')->json(), $named->json('reads.0.1'));
    }

    public function test_a_save_answers_as_before_when_nothing_comes_along(): void
    {
        $this->signIn(['role' => UserRole::Staff, 'permissions' => []]);
        $todo = ['body' => 'Call the supplier', 'status' => 'todo'];
        // A page this person may not open, nothing to read, and nonsense.
        foreach ([['/appearance', '/leads/999999'], [], 'not json', '"/todos"', [1, ['/todos']], ['/together?r[]=/todos']] as $reads) {
            $this->save('POST', '/todos', $todo, $reads)->assertCreated()->assertHeaderMissing('X-Read-Along')->assertJsonPath('data.body', 'Call the supplier');
        }
        $this->save('POST', '/todos', ['body' => ''], ['/todos'])->assertUnprocessable()->assertJsonValidationErrors('body');
        $this->browse('GET', '/api/v1/todos', headers: ['X-Read-Along' => '["/auth/me"]'])->assertOk()->assertHeaderMissing('X-Read-Along');
        // Nobody is signed in.
        $this->cookies = [];
        $this->save('POST', '/todos', $todo, ['/public/appearance'])->assertUnauthorized();
    }

    public function test_signing_in_and_out_bring_nothing_along(): void
    {
        $user = User::factory()->create(['role' => UserRole::Admin, 'email' => 'boss@example.test']);
        $in = $this->browse('POST', '/api/v1/auth/login', ['email' => $user->email, 'password' => 'password', 'area' => 'staff'], ['X-Read-Along' => '["/public/appearance"]'], 'guest');
        $in->assertOk()->assertHeaderMissing('X-Read-Along')->assertJsonMissingPath('token')->assertJsonMissingPath('answer');
        $this->signIn();
        $this->save('POST', '/auth/logout', [], ['/public/appearance'])->assertNoContent()->assertHeaderMissing('X-Read-Along');
    }

    public function test_a_page_comes_with_what_it_read_the_last_time(): void
    {
        $built = sys_get_temp_dir().'/crm-reads-'.getmypid();
        File::ensureDirectoryExists($built);
        File::put($built.'/index.html', '<html lang="en"><head><title>CRM</title></head><body></body></html>');
        File::put($built.'/pages.json', json_encode(['files' => [], 'pages' => [['path' => '^/admin/leads/([^/]+)$', 'files' => []], ['path' => '^/admin/leads$', 'files' => []]]]));
        config(['crm.frontend_build' => $built]);
        $start = function (string $address): array {
            preg_match('#id="crm-start" data-known="([^"]*)">(.*?)</script>#s', $this->browse('GET', $address)->assertOk()->getContent(), $match);

            return [json_decode(html_entity_decode($match[1]), true), json_decode($match[2], true)];
        };
        try {
            $this->signIn();
            [$first, $second] = Lead::factory()->count(2)->create();
            $this->assertSame([], $start("/admin/leads/{$first->id}")[0]);
            $this->browse('PUT', '/api/v1/page-reads', ['page' => '/admin/leads/#', 'reads' => ['/leads/{0}', '/leads/{0}/notes', '/leads/999999', '/appearance']])->assertNoContent();

            [$known, $answers] = $start("/admin/leads/{$second->id}");
            $this->assertSame(["/leads/{$second->id}", "/leads/{$second->id}/notes", '/leads/999999', '/appearance'], $known);
            $this->assertSame($second->id, $answers["/leads/{$second->id}"]['data']['id']);
            $this->assertArrayHasKey("/leads/{$second->id}/notes", $answers);
            $this->assertArrayHasKey('/auth/me', $answers);
            $this->assertArrayNotHasKey('/leads/999999', $answers);
            // With a filter it reads something else.
            $this->assertSame([], $start("/admin/leads/{$second->id}?tab=files")[0]);

            // Everybody has their own list, and only sees what they may.
            $this->signIn(['role' => UserRole::Staff, 'permissions' => []]);
            $this->assertSame([], $start("/admin/leads/{$second->id}")[0]);
            $this->browse('PUT', '/api/v1/page-reads', ['page' => '/admin/leads/#', 'reads' => ['/leads/{0}', '/appearance']])->assertNoContent();
            [$known, $answers] = $start("/admin/leads/{$second->id}");
            $this->assertCount(2, $known);
            $this->assertArrayNotHasKey('/appearance', $answers);
            $this->assertArrayNotHasKey("/leads/{$second->id}", $answers);

            $this->browse('PUT', '/api/v1/page-reads', ['page' => '/admin/leads/#', 'reads' => []])->assertNoContent();
            $this->assertSame([], $start("/admin/leads/{$second->id}")[0]);
        } finally {
            File::deleteDirectory($built);
        }
    }

    public function test_only_pages_and_reads_are_remembered(): void
    {
        $this->browse('PUT', '/api/v1/page-reads', ['page' => '/admin', 'reads' => []])->assertUnauthorized();
        $this->signIn();
        foreach ([['page' => '/sign-in'], ['page' => 'https://example.test'], ['page' => '/admin/leads?x=1'], ['reads' => ['leads']], ['reads' => ['//example.test']], ['reads' => ['/leads x']], ['reads' => array_fill(0, 17, '/leads')], ['reads' => 'no']] as $wrong) {
            $this->browse('PUT', '/api/v1/page-reads', $wrong + ['page' => '/admin/leads', 'reads' => ['/leads']])->assertUnprocessable();
        }
    }

    public function test_the_request_from_outside_is_the_current_one_again_afterwards(): void
    {
        $this->signIn();
        $this->together(['/todos', '/auth/me'])->assertOk();
        $this->assertStringContainsString('/together', app(Request::class)->getRequestUri());
    }

    public function test_what_is_saved_does_not_filter_what_is_read_along(): void
    {
        $this->signIn();
        // Some servers say the kind of the body in both ways.
        Route::middleware('api')->prefix('api/v1')->get('test-body', fn (Request $request) => response()->json(['input' => $request->all(), 'json' => $request->isJson(), 'body' => $request->getContent()]));
        $this->save('POST', '/todos', ['body' => 'Order the shingles', 'status' => 'todo'], ['/test-body?q=a'])->assertCreated();
        $answer = $this->browse('POST', '/api/v1/todos', ['body' => 'Call the supplier', 'status' => 'todo'], ['X-Read-Along' => '["/test-body?q=a"]', 'Content-Type' => 'application/json'])->assertCreated();
        $this->assertSame([['/test-body?q=a', ['input' => ['q' => 'a'], 'json' => false, 'body' => '']]], $answer->json('reads'));
    }
}
