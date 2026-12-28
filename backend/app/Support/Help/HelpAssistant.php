<?php

namespace App\Support\Help;

use Anthropic\Beta\Messages\BetaRawContentBlockDeltaEvent;
use Anthropic\Beta\Messages\BetaRawMessageDeltaEvent;
use Anthropic\Beta\Messages\BetaTextDelta;
use Anthropic\Core\Exceptions\AnthropicException;
use Anthropic\Core\Exceptions\APIStatusException;
use App\Models\User;
use App\Support\Integrations\Integrations;
use App\Support\Permissions;
use Generator;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Answers staff questions about how the CRM works. With a Claude key, Claude answers from the guides in
 * resources/help; without one, or when Claude can't answer, the best matching guide is the answer.
 * The answer is in the language of the question, with the button names of the person's screens.
 * It is told what the person's account can open and which page they are on. It never reads CRM records,
 * and questions are not stored.
 */
class HelpAssistant
{
    public const BEST = 'claude-opus-5-6';

    public const CHEAPEST = 'claude-haiku-5-5';

    /** Seconds. The website waits 28 for the whole answer. */
    private const OPEN_TIMEOUT = 18;

    private const TOTAL_TIMEOUT = 25;

    /** How well a guide has to match before it is shown as the answer, not as a suggestion. */
    private const SURE = 4.5;

    private const RULES = <<<'TEXT'
You are the help assistant inside the Smart Choice CRM, a web app that a home-improvement company's staff use every day. Staff open you from a message button and ask how something works, where to go, or how to do it. Answer from the guides below, which describe the CRM as it is.

How to answer:
- Lead with the answer. For a task, give short numbered steps with the exact button and page names from the guides, in bold.
- Keep it as short as the question allows: usually under 120 words. Skip introductions and closing offers.
- Link pages with Markdown, using only a Page address from the guides, such as [Leads](/admin/leads). A page about one record, such as one customer's page, has no address you know: say how to open it.
- Use only bold, numbered lists, bullet lists and links. No headings, tables, code or HTML.
- Answer in the language the person writes in. Keep button and page names exactly as the guides write them, even when you answer in another language, because that is what this person's screen shows.
- Use everyday words. The person may not be technical.

What to rely on:
- Say only what the guides say. If they don't cover something, say that you're not sure the CRM does it and suggest asking an administrator. Never guess a button, page or setting.
- "Needs" in a guide is the permission a person must have, or "admin" for administrators only. A note at the end of the conversation says what this person's account can do. If they lack what a task needs, say so first and tell them who can help: an administrator can do it, or can give them the permission under Settings > Staff and permissions. Then give the steps only if they would still help.
- You can't see or change anything in the CRM: no customers, invoices, messages or settings. If asked to look something up or do it for them, say so and explain where they can do it themselves.
- You only help with this CRM. For anything else, say that in one sentence.
- Never ask for passwords, keys or customer details.

The guides:

TEXT;

    public static function enabled(): bool
    {
        return (string) Integrations::value('services.anthropic.api_key') !== '';
    }

    public static function model(): string
    {
        return (string) Integrations::value('services.anthropic.model') ?: self::BEST;
    }

    /**
     * The answer as it is written: text parts, then one "done" (or an "error" when it stopped halfway).
     *
     * @param  non-empty-list<array{role: string, content: string}>  $messages  the conversation, ending with the question
     * @return Generator<int, array<string, mixed>>
     */
    public static function answer(User $user, array $messages, string $page): Generator
    {
        $question = $messages[array_key_last($messages)]['content'];
        $locale = HelpGuide::languageOf($question, self::language($user));
        $note = null;
        if (self::enabled()) {
            if (self::withinDailyLimit($user)) {
                $started = false;
                try {
                    foreach (self::askClaude($user, $messages, $page, $locale) as $text) {
                        $started = true;
                        yield ['type' => 'text', 'text' => $text];
                    }
                    if ($started) {
                        yield ['type' => 'done', 'source' => 'assistant', 'suggestions' => []];

                        return;
                    }
                    $note = __('The assistant had no answer for that, so here is the closest guide.', [], $locale);
                } catch (AnthropicException $error) {
                    // Never the message: it can quote the request.
                    Log::warning('Help assistant request failed', ['error' => $error::class, 'status' => $error instanceof APIStatusException ? $error->status : null]);
                    if ($started) {
                        yield ['type' => 'error', 'message' => __('The answer was cut off. Please ask again.', [], $locale)];

                        return;
                    }
                    $note = $user->isAdmin() && $error instanceof APIStatusException && $error->status < 429
                        ? __('Claude turned the request down, so here is the closest guide. Check the key and the credit left: open [Add-ons and connections](/admin/addons) and test AI assistant (Claude).', [], $locale)
                        : __('The assistant can\'t be reached right now, so here is the closest guide.', [], $locale);
                }
            } else {
                $note = __('The assistant has reached today\'s limit, so here is the closest guide.', [], $locale);
            }
        }
        yield from self::answerFromGuides($user, $question, $note, $locale);
    }

    /** @return Generator<int, string> */
    private static function askClaude(User $user, array $messages, string $page, string $locale): Generator
    {
        $model = self::model();
        $deadline = microtime(true) + self::TOTAL_TIMEOUT;
        // If a safety check stops Claude Opus, the API asks another model by itself. Haiku has no such stand-in.
        $standIn = $model === self::CHEAPEST ? [] : ['fallbacks' => 'default', 'betas' => ['server-side-fallback-2026-07-01']];
        $stream = app(ClaudeClient::class)->make(self::OPEN_TIMEOUT)->beta->messages->createStream(...[
            'model' => $model,
            'maxTokens' => 3000,
            'outputConfig' => ['effort' => 'low'],
            // The same for everyone who reads in that language, so Claude keeps it cached between questions.
            'system' => [['type' => 'text', 'text' => self::RULES.HelpGuide::reference(self::language($user)), 'cacheControl' => ['type' => 'ephemeral']]],
            'messages' => [...$messages, ['role' => 'system', 'content' => self::about($user, $page)]],
            ...$standIn,
        ]);
        try {
            foreach ($stream as $event) {
                if ($event instanceof BetaRawContentBlockDeltaEvent && $event->delta instanceof BetaTextDelta && $event->delta->text !== '') {
                    yield $event->delta->text;
                } elseif ($event instanceof BetaRawMessageDeltaEvent && in_array($event->delta->stopReason, ['refusal', 'max_tokens'], true)) {
                    Log::info('Help assistant stopped early', ['reason' => $event->delta->stopReason]);
                }
                if (microtime(true) > $deadline) {
                    yield __(' … (This took too long. Please ask a shorter question.)', [], $locale);

                    return;
                }
            }
        } finally {
            $stream->close();
        }
    }

    /** The language of the person's screens. Passed along by hand: the answer is written after the request's own language is reset. */
    private static function language(User $user): string
    {
        return $user->preferredLocale() === 'es' ? 'es' : 'en';
    }

    /** What Claude is told about the person: what their account can open and the page they are on. No name or email. */
    private static function about(User $user, string $page): string
    {
        $labels = Permissions::catalog();
        $can = $user->isAdmin()
            ? 'This person is an administrator and can do everything in the guides.'
            : 'This person is not an administrator. Permissions they have: '.(implode('; ', array_map(
                fn (string $key): string => $key.' ("'.(is_array($labels[$key] ?? null) ? ($labels[$key]['label'] ?? $key) : ($labels[$key] ?? $key)).'")',
                $user->effectivePermissions(),
            )) ?: 'none').'.';

        return $can.' They are on the page '.$page.'.';
    }

    /** @return Generator<int, array<string, mixed>> */
    private static function answerFromGuides(User $user, string $question, ?string $note, string $locale): Generator
    {
        $found = HelpGuide::search($question, $locale);
        $best = $found[0] ?? null;
        $sure = $best !== null && $best['score'] >= self::SURE;
        $parts = $note === null ? [] : [$note];
        if ($sure) {
            $guide = $best['guide'];
            $parts[] = '**'.$guide->title.'**';
            if (! $guide->allowedFor($user)) {
                $parts[] = $guide->needs === 'admin'
                    ? __('Only an administrator can do this. Ask one of them, or share these steps:', [], $locale)
                    : __('Your account can\'t do this yet. An administrator can turn it on for you under Settings > Staff and permissions.', [], $locale);
            }
            $parts[] = $guide->bodyFor(self::language($user));
            if ($guide->page !== null && $guide->page !== '/admin' && $guide->allowedFor($user)) {
                $parts[] = '['.__('Open this page', [], $locale).']('.$guide->page.')';
            }
        } else {
            $parts[] = $found === []
                ? __('I couldn\'t find a guide for that. Try other words, such as "add a lead" or "record a payment", or ask an administrator.', [], $locale)
                : __('I\'m not sure which guide fits. Try one of these, or ask with other words:', [], $locale);
        }
        yield ['type' => 'text', 'text' => implode("\n\n", $parts)];
        $others = array_filter($found, fn (array $entry, int $index): bool => $index >= ($sure ? 1 : 0) && $entry['score'] >= ($sure ? 0.6 * $best['score'] : 0), ARRAY_FILTER_USE_BOTH);
        yield ['type' => 'done', 'source' => 'guides', 'suggestions' => array_map(fn (array $entry): string => $entry['guide']->title, array_slice(array_values($others), 0, 3))];
    }

    /** Keeps a busy day or a stuck key from running up a bill. */
    private static function withinDailyLimit(User $user): bool
    {
        $day = now()->toDateString();
        $limits = [
            'help-assistant:'.$day.':'.$user->id => (int) config('services.anthropic.daily_per_person'),
            'help-assistant:'.$day => (int) config('services.anthropic.daily_total'),
        ];
        foreach ($limits as $key => $limit) {
            if (RateLimiter::tooManyAttempts($key, $limit)) {
                return false;
            }
        }
        foreach (array_keys($limits) as $key) {
            RateLimiter::hit($key, 86400);
        }

        return true;
    }
}
