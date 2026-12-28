<?php

namespace Tests\Feature;

use Anthropic\Client;
use App\Enums\UserRole;
use App\Models\User;
use App\Support\Help\ClaudeClient;
use App\Support\Help\HelpAssistant;
use App\Support\Integrations\Integrations;
use App\Support\ModuleLock;
use GuzzleHttp\Client as Guzzle;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Psr\Http\Message\RequestInterface;
use Tests\TestCase;

class VoiceAiTest extends TestCase
{
    use RefreshDatabase;

    /** Made up, and built so secret scanners don't take it for a real one. */
    private const KEY = 'sk-'.'ant-'.'test-000000000000000000000000';

    private const QUESTION = ['said' => ['uh put the thing for Smith on Friday'], 'lang' => 'en', 'pages' => [['id' => '/admin/tasks', 'name' => 'Tasks', 'filters' => ['mine'], 'search' => true]],
        'records' => [['id' => 'task', 'name' => 'task']], 'here' => ['page' => '', 'boxes' => [], 'buttons' => ['Filters']], 'before' => '', 'today' => '2026-12-27 Sunday'];

    /** @var list<array{request: RequestInterface}> what was sent to Claude */
    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        ModuleLock::change('voice', true, null);
        Integrations::forget();
    }

    protected function tearDown(): void
    {
        Integrations::forget();
        parent::tearDown();
    }

    private function signIn(UserRole $role = UserRole::Staff): User
    {
        $user = User::factory()->create(['role' => $role, 'permissions' => []]);
        Sanctum::actingAs($user);

        return $user;
    }

    /** Turns the AI on, with these answers from a stand-in for the Claude API. */
    private function claudeAnswers(Response ...$responses): void
    {
        config(['services.anthropic.api_key' => self::KEY]);
        $stack = HandlerStack::create(new MockHandler($responses));
        $stack->push(Middleware::history($this->sent));
        $http = new Guzzle(['handler' => $stack, 'http_errors' => false]);
        $this->app->bind(ClaudeClient::class, fn () => new class($http) extends ClaudeClient
        {
            public function __construct(private Guzzle $http) {}

            public function make(float $timeout): Client
            {
                return new Client(apiKey: (string) Integrations::value('services.anthropic.api_key'), baseUrl: 'https://claude.test', requestOptions: ['maxRetries' => 0, 'transporter' => $this->http], openTelemetry: false);
            }
        });
    }

    private function answer(array $plan, string $stop = 'end_turn'): Response
    {
        return new Response(200, ['Content-Type' => 'application/json'], json_encode(['id' => 'msg_1', 'type' => 'message', 'role' => 'assistant', 'model' => HelpAssistant::BEST,
            'content' => [['type' => 'thinking', 'thinking' => '', 'signature' => 'x'], ['type' => 'text', 'text' => json_encode($plan)]], 'stop_reason' => $stop, 'stop_sequence' => null, 'usage' => ['input_tokens' => 10, 'output_tokens' => 5]]));
    }

    private function step(string $do, array $more = []): array
    {
        return $more + ['do' => $do, 'target' => '', 'query' => '', 'filter' => '', 'number' => 0, 'fields' => []];
    }

    public function test_without_a_key_nothing_is_sent_and_customers_are_refused(): void
    {
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertUnauthorized();
        $this->claudeAnswers();
        config(['services.anthropic.api_key' => '']);
        $this->signIn();
        $this->getJson('/api/v1/voice')->assertOk()->assertExactJson(['data' => ['ai' => false]]);
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertOk()->assertExactJson(['data' => null]);
        $this->signIn(UserRole::Customer);
        $this->getJson('/api/v1/voice')->assertForbidden();
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertForbidden();
        $this->assertSame([], $this->sent);
    }

    public function test_an_unclear_sentence_comes_back_as_steps(): void
    {
        $user = $this->signIn();
        $this->claudeAnswers($this->answer(['steps' => [$this->step('create', ['target' => 'task', 'fields' => [['box' => 'title', 'value' => 'Smith'], ['box' => 'due date', 'value' => '2027-01-01']]])], 'reply' => 'ignored', 'lang' => 'en']),
            $this->answer(['steps' => [], 'reply' => 'Which customer?', 'lang' => 'en']), $this->answer(['steps' => [$this->step('delete_everything')], 'reply' => '', 'lang' => 'en']),
            $this->answer(['steps' => [$this->step('save')], 'reply' => '', 'lang' => 'en'], 'max_tokens'), new Response(401, ['Content-Type' => 'application/json'], '{"type":"error","error":{"type":"authentication_error","message":"no"}}'));
        $this->getJson('/api/v1/voice')->assertExactJson(['data' => ['ai' => true]]);
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertOk()->assertJsonPath('data.steps.0.do', 'create')->assertJsonPath('data.steps.0.fields.1.value', '2027-01-01')->assertJsonPath('data.reply', '');
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertOk()->assertJsonPath('data.steps', [])->assertJsonPath('data.reply', 'Which customer?');
        // Something that is not on the list, an answer cut short, and a refused key: the rules manage alone.
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertOk()->assertJsonPath('data', null);
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertOk()->assertJsonPath('data', null);
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertOk()->assertJsonPath('data', null);

        $body = json_decode((string) $this->sent[0]['request']->getBody(), true);
        $this->assertSame([HelpAssistant::BEST, 'low', 'json_schema', 'default'], [$body['model'], $body['output_config']['effort'], $body['output_config']['format']['type'], $body['fallbacks']]);
        $this->assertSame('ephemeral', $body['system'][1]['cache_control']['type']);
        $this->assertStringContainsString('for Smith', $body['messages'][0]['content']);
        $this->assertStringNotContainsString($user->email, json_encode($body));
    }

    public function test_a_day_has_a_limit(): void
    {
        config(['services.anthropic.voice_daily_per_person' => 1, 'services.anthropic.model' => HelpAssistant::CHEAPEST]);
        $this->signIn();
        $this->claudeAnswers($this->answer(['steps' => [$this->step('back')], 'reply' => '', 'lang' => 'es']));
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertJsonPath('data.lang', 'es');
        $this->postJson('/api/v1/voice/think', self::QUESTION)->assertOk()->assertJsonPath('data', null);
        $this->assertCount(1, $this->sent);
        $this->assertArrayNotHasKey('fallbacks', json_decode((string) $this->sent[0]['request']->getBody(), true));
        $this->postJson('/api/v1/voice/think', ['said' => []] + self::QUESTION)->assertUnprocessable();
    }
}
