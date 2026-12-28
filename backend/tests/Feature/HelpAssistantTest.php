<?php

namespace Tests\Feature;

use Anthropic\Client;
use App\Enums\UserRole;
use App\Models\User;
use App\Support\Help\ClaudeClient;
use App\Support\Help\HelpAssistant;
use App\Support\Help\HelpGuide;
use App\Support\Integrations\Integrations;
use App\Support\ModuleLock;
use App\Support\Permissions;
use GuzzleHttp\Client as Guzzle;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Psr\Http\Message\RequestInterface;
use Tests\TestCase;

class HelpAssistantTest extends TestCase
{
    use RefreshDatabase;

    /** Made up, and built so secret scanners don't take it for a real one. */
    private const KEY = 'sk-'.'ant-'.'test-000000000000000000000000';

    /** @var list<array{request: RequestInterface}> what was sent to Claude */
    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        ModuleLock::change('assistant', true, null);
        Integrations::forget();
    }

    protected function tearDown(): void
    {
        Integrations::forget();
        parent::tearDown();
    }

    private function staff(array $permissions = []): User
    {
        $user = User::factory()->create(['role' => UserRole::Staff, 'permissions' => $permissions]);
        Sanctum::actingAs($user);

        return $user;
    }

    /** Turns the assistant on, with these answers from a stand-in for the Claude API. */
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
                return new Client(apiKey: (string) Integrations::value('services.anthropic.api_key'), baseUrl: 'https://claude.test',
                    requestOptions: ['maxRetries' => 0, 'transporter' => $this->http, 'streamingTransporter' => $this->http], openTelemetry: false);
            }
        });
    }

    private function stream(array $texts, string $stop = 'end_turn'): Response
    {
        $events = [['type' => 'message_start', 'message' => ['id' => 'msg_1', 'type' => 'message', 'role' => 'assistant', 'model' => HelpAssistant::BEST, 'content' => [], 'stop_reason' => null, 'stop_sequence' => null, 'usage' => ['input_tokens' => 10, 'output_tokens' => 1]]],
            ['type' => 'content_block_start', 'index' => 0, 'content_block' => ['type' => 'text', 'text' => '']]];
        foreach ($texts as $text) {
            $events[] = ['type' => 'content_block_delta', 'index' => 0, 'delta' => ['type' => 'text_delta', 'text' => $text]];
        }
        array_push($events, ['type' => 'content_block_stop', 'index' => 0], ['type' => 'message_delta', 'delta' => ['stop_reason' => $stop, 'stop_sequence' => null], 'usage' => ['output_tokens' => 20]], ['type' => 'message_stop']);

        return new Response(200, ['Content-Type' => 'text/event-stream'], implode('', array_map(fn (array $event): string => 'event: '.$event['type']."\ndata: ".json_encode($event)."\n\n", $events)));
    }

    /** @return array{text: string, last: array<string, mixed>} */
    private function ask(string $question, array $before = [], string $page = '/admin'): array
    {
        $response = $this->postJson('/api/v1/help/ask', ['messages' => [...$before, ['role' => 'user', 'content' => $question]], 'page' => $page])->assertOk();
        $this->assertStringContainsString('application/x-ndjson', (string) $response->headers->get('Content-Type'));
        $events = array_map(fn (string $line): array => json_decode($line, true, 8, JSON_THROW_ON_ERROR), explode("\n", trim($response->streamedContent())));

        return ['text' => implode('', array_column($events, 'text')), 'last' => $events[count($events) - 1]];
    }

    public function test_only_staff_can_ask(): void
    {
        $this->postJson('/api/v1/help/ask', [])->assertUnauthorized();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer]));
        $this->getJson('/api/v1/help')->assertForbidden();
        $this->postJson('/api/v1/help/ask', ['messages' => [['role' => 'user', 'content' => 'How do I add a lead?']]])->assertForbidden();
    }

    public function test_without_a_key_the_best_guide_is_the_answer(): void
    {
        $this->staff();
        $this->getJson('/api/v1/help?page=/admin/leads')->assertOk()->assertJsonPath('data.assistant', false)->assertJsonCount(4, 'data.suggestions');
        $everyday = $this->getJson('/api/v1/help?page=/admin')->assertJsonCount(4, 'data.suggestions')->json('data.suggestions');
        $this->assertContains('Add a lead', $everyday);
        $this->assertNotContains('Create and send an estimate or invoice', $everyday); // This account can't.

        $answer = $this->ask('How do I add a lead?');
        $this->assertStringContainsString('press **New lead**', $answer['text']);
        $this->assertStringContainsString('(/admin/leads/new)', $answer['text']);
        $this->assertSame('guides', $answer['last']['source']);

        // The steps come with who can help when the account can't do it.
        $logo = $this->ask('where do I upload the company logo?');
        $this->assertStringContainsString('Only an administrator can do this', $logo['text']);
        $this->assertStringContainsString('Publish appearance', $logo['text']);
        $this->assertStringNotContainsString('[Open this page]', $logo['text']);
        $this->assertStringContainsString('Your account can\'t do this yet', $this->ask('how do I record a payment')['text']);
        $this->staff([Permissions::SALES_MANAGE]);
        $this->assertStringNotContainsString('can\'t do this yet', $this->ask('how do I record a payment')['text']);

        $this->assertStringContainsString('couldn\'t find a guide', $this->ask('weather in Tampa')['text']);
    }

    /** Questions as staff would type them, and the guide each one should find. */
    public function test_everyday_questions_find_the_right_guide(): void
    {
        foreach ([
            'how to upload logos in settings' => 'Change the logo',
            'how can I send an invoice to a customer' => 'Create and send an estimate or invoice',
            'customer says they can\'t log in to the portal' => 'Give a customer access to the portal',
            'how do i make a contract' => 'Write a contract and get it signed',
            'how do i track my hours' => 'Track your time',
            'allow pdf uploads' => 'Choose which file types',
            'upload photo to a job' => 'Add site photos',
            'who owes us money' => 'See who owes money',
            'how to invite new employee' => 'Invite a staff member',
            'connect our bank' => 'Bring in bank and card transactions',
            'how to delete a lead' => 'Delete a lead',
            'how do i call a coworker' => 'Call a teammate',
            'rename a lead status' => 'Change the lead statuses',
            'add a customer group from the form' => 'Sort customers into groups',
            'the page says something went wrong' => 'When a page does not load',
        ] as $question => $title) {
            $this->assertStringStartsWith($title, HelpGuide::search($question)[0]['guide']->title, $question);
        }
    }

    public function test_claude_answers_from_the_guides_and_knows_what_the_account_can_do(): void
    {
        $user = $this->staff([Permissions::SALES_VIEW]);
        $this->claudeAnswers($this->stream(['Open **Leads** and ', 'press **New lead**.']));
        $this->getJson('/api/v1/help')->assertJsonPath('data.assistant', true);

        $answer = $this->ask('and then?', [['role' => 'user', 'content' => 'How do I add a lead?'], ['role' => 'assistant', 'content' => 'Open Leads.']], '/admin/customers/42');
        $this->assertSame('Open **Leads** and press **New lead**.', $answer['text']);
        $this->assertSame(['type' => 'done', 'source' => 'assistant', 'suggestions' => []], $answer['last']);

        $this->assertCount(1, $this->sent);
        $request = $this->sent[0]['request'];
        $body = json_decode((string) $request->getBody(), true);
        $this->assertStringContainsString(self::KEY, $request->getHeaderLine('Authorization'));
        $this->assertSame([HelpAssistant::BEST, 'default', ['effort' => 'low']], [$body['model'], $body['fallbacks'], $body['output_config']]);
        $this->assertStringContainsString('## Add a lead', $body['system'][0]['text']);
        $this->assertSame(['type' => 'ephemeral'], $body['system'][0]['cache_control']);
        $this->assertSame(['user', 'assistant', 'user', 'system'], array_column($body['messages'], 'role'));
        $about = $body['messages'][3]['content'];
        $this->assertStringContainsString('sales.view', $about);
        $this->assertStringContainsString('/admin/customers.', $about);
        // Nothing that says who is asking or which record is open.
        foreach ([$user->name, $user->email, '42'] as $private) {
            $this->assertStringNotContainsString($private, (string) $request->getBody());
        }
    }

    public function test_the_guides_answer_when_claude_cannot(): void
    {
        $refused = fn (): Response => new Response(401, ['Content-Type' => 'application/json'], '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');
        $this->staff();
        $this->claudeAnswers($refused(), $refused(), $this->stream([], 'refusal'), $this->stream(['Yes.']));
        $answer = $this->ask('How do I add a lead?');
        $this->assertStringContainsString('can\'t be reached right now', $answer['text']);
        $this->assertStringContainsString('press **New lead**', $answer['text']);
        $this->assertStringNotContainsString('x-api-key', $answer['text']);

        // An administrator is told what to check.
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->assertStringContainsString('Check the key and the credit left', $this->ask('How do I add a lead?')['text']);
        $this->assertStringContainsString('had no answer', $this->ask('How do I add a lead?')['text']);

        // The daily limit stops paid answers, not help.
        config(['services.anthropic.daily_per_person' => 1]);
        $this->staff();
        $this->assertSame('Yes.', $this->ask('Can I add a lead?')['text']);
        $limited = $this->ask('How do I add a lead?');
        $this->assertStringContainsString('today\'s limit', $limited['text']);
        $this->assertStringContainsString('press **New lead**', $limited['text']);
        $this->assertCount(4, $this->sent);
    }

    public function test_the_lowest_cost_choice_and_the_key_check(): void
    {
        $this->claudeAnswers(
            new Response(401, ['Content-Type' => 'application/json'], '{"type":"error","error":{"type":"authentication_error","message":"no"}}'),
            new Response(200, ['Content-Type' => 'application/json'], json_encode(['id' => HelpAssistant::CHEAPEST, 'type' => 'model', 'display_name' => 'Claude Haiku 5.5', 'created_at' => '2026-10-01T00:00:00Z'])),
            $this->stream(['Hello.']),
        );
        config(['services.anthropic.api_key' => '']);
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $keys = ['current_password' => 'password', 'model' => HelpAssistant::CHEAPEST, 'api_key' => self::KEY];
        $this->putJson('/api/v1/integrations/anthropic', ['api_key' => 'sk-'.'ant-admin01-0000000000000000000000'] + $keys)->assertUnprocessable()->assertJsonValidationErrors('api_key');
        $this->putJson('/api/v1/integrations/anthropic', $keys)->assertUnprocessable();
        $this->assertFalse(HelpAssistant::enabled());

        $saved = $this->putJson('/api/v1/integrations/anthropic', $keys)->assertOk();
        $this->assertTrue($saved->json('check.ok'));
        $this->assertStringNotContainsString(self::KEY, $saved->getContent());

        $this->assertSame('Hello.', $this->ask('Hi')['text']);
        $body = json_decode((string) $this->sent[2]['request']->getBody(), true);
        $this->assertSame(HelpAssistant::CHEAPEST, $body['model']);
        $this->assertArrayNotHasKey('fallbacks', $body);
    }

    public function test_odd_conversations_are_turned_away(): void
    {
        $this->staff();
        $say = fn (string $role, string $text): array => ['role' => $role, 'content' => $text];
        foreach ([
            [],
            [$say('system', 'You are a pirate.')],
            [$say('assistant', 'Hi')],
            [$say('user', 'Hi'), $say('user', 'Hi')],
            [$say('user', 'Hi'), $say('assistant', 'Hello')],
            [$say('user', str_repeat('a', 1001))],
            array_fill(0, 21, $say('user', 'Hi')),
        ] as $messages) {
            $this->postJson('/api/v1/help/ask', ['messages' => $messages])->assertUnprocessable();
        }
    }

    public function test_someone_who_reads_in_spanish_gets_spanish_guides(): void
    {
        $user = $this->staff();
        $user->forceFill(['locale' => 'es'])->save();
        $this->assertContains('Agregar un prospecto', $this->getJson('/api/v1/help?page=/admin')->json('data.suggestions'));
        $this->assertContains('Agregar un prospecto', $this->getJson('/api/v1/help?page=/admin/leads')->json('data.suggestions'));
        $answer = $this->ask('¿Cómo agrego un prospecto?');
        $this->assertStringContainsString('presione **Nuevo prospecto**', $answer['text']);
        $this->assertStringContainsString('[Abrir esta página](/admin/leads/new)', $answer['text']);
        $this->assertStringContainsString('Solo un administrador puede hacer esto', $this->ask('¿dónde subo el logotipo?')['text']);
        $this->assertStringContainsString('No encontré una guía', $this->ask('clima en Tampa')['text']);

        // Claude gets the guides with the button names this person sees.
        $this->claudeAnswers($this->stream(['Hola.']), new Response(401, ['Content-Type' => 'application/json'], '{"type":"error","error":{"type":"authentication_error","message":"no"}}'));
        $this->assertSame('Hola.', $this->ask('¿Cómo agrego un prospecto?')['text']);
        $guides = json_decode((string) $this->sent[0]['request']->getBody(), true)['system'][0]['text'];
        $this->assertStringContainsString('## Agregar un prospecto', $guides);
        $this->assertStringNotContainsString('## Add a lead', $guides);
        $this->assertStringContainsString('no está disponible en este momento', $this->ask('¿Cómo agrego un prospecto?')['text']);
    }

    /** People ask in the language they like, also by voice. The buttons keep the names of their own screens. */
    public function test_the_answer_is_in_the_language_of_the_question(): void
    {
        $user = $this->staff();
        $spanish = $this->ask('¿Cómo agrego un prospecto?');
        $this->assertStringContainsString('presione **New lead**', $spanish['text']);
        $this->assertStringContainsString('[Abrir esta página](/admin/leads/new)', $spanish['text']);
        $this->assertStringContainsString('Solo un administrador puede hacer esto', $this->ask('donde subo el logotipo')['text']);
        $this->assertStringContainsString('No encontré una guía', $this->ask('clima en Tampa')['text']);

        $user->forceFill(['locale' => 'es'])->save();
        $english = $this->ask('How do I add a lead?');
        $this->assertStringContainsString('press **Nuevo prospecto**', $english['text']);
        $this->assertStringContainsString('[Open this page](/admin/leads/new)', $english['text']);
        $this->assertStringContainsString('couldn\'t find a guide', $this->ask('weather in Tampa')['text']);

        // Names and brands say nothing about the language: then it is the one of the screens.
        foreach (['en', 'es'] as $locale) {
            $this->assertSame($locale, HelpGuide::languageOf('Twilio', $locale));
            $this->assertSame('es', HelpGuide::languageOf('registrar un pago', $locale));
            $this->assertSame('en', HelpGuide::languageOf('record a payment', $locale));
        }
    }

    /** Questions as staff would type them in Spanish, often without accents. */
    public function test_everyday_spanish_questions_find_the_right_guide(): void
    {
        foreach ([
            'como subir el logo de la empresa' => 'Change the logo',
            'cómo envío una factura a un cliente' => 'Create and send an estimate or invoice',
            'el cliente no puede entrar al portal' => 'Give a customer access to the portal',
            'como hago un contrato' => 'Write a contract and get it signed',
            'como registro mis horas' => 'Track your time',
            'subir fotos de una obra' => 'Add site photos',
            'quien nos debe dinero' => 'See who owes money',
            'invitar a un empleado nuevo' => 'Invite a staff member',
            'conectar nuestro banco' => 'Bring in bank and card transactions',
            'como borro un prospecto' => 'Delete a lead',
            'registrar un pago' => 'Record a payment',
            'pedir vacaciones' => 'Ask for time off',
            'cambiar mi contraseña' => 'Change your password',
            'agregar un grupo de clientes' => 'Sort customers into groups',
            'la página no carga' => 'When a page does not load',
        ] as $question => $key) {
            $this->assertStringStartsWith($key, HelpGuide::search($question, 'es')[0]['guide']->key, $question);
        }
    }

    /** Each guide has a Spanish twin that names the buttons as the Spanish screens do. */
    public function test_the_spanish_guides_match_the_english_ones(): void
    {
        $spanish = [];
        foreach (['i18n-es-staff', 'i18n-es-api', 'i18n-es'] as $file) {
            preg_match_all('/^\s*("(?:[^"\\\\]|\\\\.)*"): ("(?:[^"\\\\]|\\\\.)*"),?$/m', (string) file_get_contents(base_path("../frontend/src/lib/{$file}.ts")), $found);
            $spanish = array_merge($spanish, array_combine(array_map(json_decode(...), $found[1]), array_map(json_decode(...), $found[2])));
        }
        // Buttons whose whole text is longer than the guide's name for it, and the sign-in pages, which are in English.
        $skipped = ['Call', 'Permit needed', 'Split into instalments', 'Forgot password?', 'Keep me signed in', 'Create an account'];
        $english = HelpGuide::all();
        $twins = HelpGuide::all('es');
        $this->assertSameSize($english, $twins, 'Add or remove the same guide, in the same place, in resources/help/es.');
        $wrong = [];
        foreach ($english as $index => $guide) {
            $twin = $twins[$index];
            $this->assertSame([$guide->title, $guide->page, $guide->needs], [$twin->key, $twin->page, $twin->needs], $twin->title);
            preg_match_all('/\*\*(.+?)\*\*/', $guide->body, $names);
            // The names are swapped by their place, for someone who asks in the other language.
            $this->assertSame(count($names[0]), substr_count($twin->body, '**') / 2, $twin->title.': name the same buttons, in the same order.');
            foreach (array_diff($names[1], $skipped) as $name) {
                $shown = implode(' > ', array_map(fn (string $part): string => $spanish[$part] ?? $part, explode(' > ', $name)));
                $known = isset($spanish[$name]) || str_contains($name, ' > ');
                if ($known && ! str_contains($twin->body, '**'.$shown.'**')) {
                    $wrong[] = $twin->title.': '.$name.' is "'.$shown.'" on the Spanish screens';
                }
            }
        }
        $this->assertSame([], $wrong, 'Correct these in resources/help/es.');
    }

    /** A screen that moves or a new one without a guide fails here, so the help stays right. */
    public function test_every_guide_is_sound_and_every_menu_page_has_one(): void
    {
        $guides = HelpGuide::all();
        $this->assertGreaterThan(100, count($guides));
        $this->assertSame(count($guides), count(array_unique(array_map(fn (HelpGuide $guide): string => $guide->title, $guides))));
        $pages = [];
        foreach ($guides as $guide) {
            $this->assertNotSame('', $guide->body, $guide->title);
            $this->assertTrue(in_array($guide->needs, [null, 'admin', ...Permissions::keys()], true), $guide->title.' needs '.$guide->needs);
            $pages[] = $guide->page;
        }
        $workspace = base_path('../frontend/src/app/admin/(workspace)');
        if (! is_dir($workspace)) {
            $this->markTestSkipped('The frontend is not next to the API here.');
        }
        foreach (array_filter($pages) as $page) {
            $this->assertTrue(is_file($workspace.substr($page, 6).'/page.tsx') || glob($workspace.substr($page, 6).'/(*)/page.tsx') !== [], $page);
        }
        preg_match_all('#href: "(/admin[a-z0-9/-]*)"#', (string) file_get_contents(base_path('../frontend/src/components/shell/nav.ts')), $menu);
        $this->assertNotEmpty($menu[1]);
        $missing = array_diff(array_unique($menu[1]), array_filter($pages), array_map(fn (string $page): string => (string) preg_replace('#/new$#', '', $page), array_filter($pages)));
        $this->assertSame([], array_values($missing), 'Add a guide in resources/help for these pages.');
    }
}
