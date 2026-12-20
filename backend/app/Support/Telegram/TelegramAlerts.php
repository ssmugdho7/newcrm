<?php

namespace App\Support\Telegram;

use App\Models\CrmSetting;
use App\Models\Lead;
use App\Models\LeadSource;
use App\Models\RecordActivity;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\User;
use App\Support\Integrations\Integrations;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Short alerts posted to Telegram chats through a bot, as the legacy telegram_chat module did for
 * new leads, invoices and payments. Off until TELEGRAM_BOT_TOKEN is set on the server and an
 * administrator adds a chat and ticks the events. Alerts go out after the response is sent, so a
 * slow or failing Telegram never holds up or breaks the action that caused them.
 */
final class TelegramAlerts
{
    public const KEY = 'telegram';

    public const MAX_CHATS = 5;

    /** @return array<string, array{label: string, description: string}> */
    public static function events(): array
    {
        return [
            'lead_created' => ['label' => 'New lead', 'description' => 'Added by staff, from a web form or from Facebook lead ads.'],
            'invoice_published' => ['label' => 'Invoice published', 'description' => 'When an invoice leaves draft.'],
            'payment_received' => ['label' => 'Payment received', 'description' => 'Recorded by staff or paid online by card.'],
            'ticket_created' => ['label' => 'New support ticket', 'description' => 'Opened by a customer in the portal or by email.'],
            'booking_requested' => ['label' => 'Booking request', 'description' => 'A customer asks for a visit on the booking page.'],
            'job_application' => ['label' => 'Job application', 'description' => 'Someone applies for a job through the application form.'],
        ];
    }

    public static function configured(): bool
    {
        return self::token() !== '';
    }

    /** @return array{chats: list<array{id: string, name: string}>, events: array<string, bool>} */
    public static function settings(): array
    {
        $saved = (array) CrmSetting::read(self::KEY, []);
        $chats = [];
        foreach ((array) ($saved['chats'] ?? []) as $chat) {
            if (is_array($chat) && self::validChatId((string) ($chat['id'] ?? ''))) {
                $chats[] = ['id' => (string) $chat['id'], 'name' => (string) ($chat['name'] ?? '')];
            }
        }
        $events = [];
        foreach (array_keys(self::events()) as $key) {
            $events[$key] = (bool) ($saved['events'][$key] ?? false);
        }

        return ['chats' => array_slice($chats, 0, self::MAX_CHATS), 'events' => $events];
    }

    /** @param array{chats: list<array{id: string, name: string}>, events: array<string, bool>} $settings */
    public static function save(array $settings, ?User $by): void
    {
        CrmSetting::write(self::KEY, $settings, $by?->id);
    }

    /** A numeric chat id (groups are negative) or a public channel's @name. */
    public static function validChatId(string $id): bool
    {
        return (bool) preg_match('/^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/', $id);
    }

    /**
     * Posts the alert to every chat when the event is on. Never throws: a failure is logged.
     * The link is a path in the CRM, such as /admin/leads/12.
     */
    public static function notify(string $event, string $title, ?string $detail = null, ?string $path = null): void
    {
        if (! self::configured()) {
            return;
        }
        $settings = self::settings();
        if (! ($settings['events'][$event] ?? false) || $settings['chats'] === []) {
            return;
        }
        $text = self::message($title, $detail, $path);
        $chats = array_column($settings['chats'], 'id');
        $deliver = function () use ($chats, $text, $event): void {
            foreach ($chats as $chat) {
                try {
                    self::send($chat, $text);
                } catch (RuntimeException $error) {
                    Log::warning('Telegram alert not sent', ['event' => $event, 'chat' => $chat, 'error' => $error->getMessage()]);
                }
            }
        };
        // A queue worker or scheduled command has no response to wait for, and its terminating
        // callbacks would only run when the worker stops, so it sends straight away.
        if (app()->runningInConsole()) {
            $deliver();
        } else {
            app()->terminating($deliver);
        }
    }

    /** @param string $via How it arrived, such as "Added by Dana" or "Web form: Free quote". */
    public static function lead(Lead $lead, string $via): void
    {
        $source = LeadSource::query()->where('key', $lead->source)->value('name') ?? $lead->source;
        self::notify('lead_created', "New lead: {$lead->name}", "{$via} · Source: {$source}", "/admin/leads/{$lead->id}");
    }

    public static function invoice(SalesDocument $document): void
    {
        if ($document->kind !== 'invoice') {
            return;
        }
        $customer = $document->customerAccount()->value('name');
        self::notify('invoice_published', 'Invoice '.$document->number().' published', trim(($customer ?? '').' · '.RecordActivity::money((int) $document->total_cents), ' ·'),
            "/admin/sales/{$document->id}");
    }

    public static function payment(SalesPayment $payment): void
    {
        $invoice = $payment->document()->first();
        if ($invoice === null) {
            return;
        }
        $customer = $invoice->customerAccount()->value('name');
        $method = $payment->method === 'square' ? 'card online' : str_replace('_', ' ', (string) $payment->method);
        self::notify('payment_received', 'Payment received: '.RecordActivity::money((int) $payment->amount_cents),
            trim(($customer ?? '').' · Invoice '.$invoice->number().' · '.$method, ' ·'), "/admin/sales/{$invoice->id}");
    }

    public static function message(string $title, ?string $detail = null, ?string $path = null): string
    {
        $lines = [mb_substr(trim($title), 0, 300)];
        if (filled($detail)) {
            $lines[] = mb_substr(trim((string) $detail), 0, 1000);
        }
        if ($path !== null) {
            $lines[] = rtrim((string) config('crm.frontend_url'), '/').$path;
        }

        return implode("\n", $lines);
    }

    /** Sends one plain-text message. Throws with Telegram's own reason when it refuses. */
    public static function send(string $chat, string $text): void
    {
        $body = self::call('sendMessage', ['chat_id' => $chat, 'text' => $text, 'disable_web_page_preview' => true]);
        if (! ($body['ok'] ?? false)) {
            throw new RuntimeException('Telegram refused it: '.self::reason($body));
        }
    }

    /**
     * The chats that recently wrote to the bot or added it, so an administrator can pick one
     * instead of hunting for its id. Telegram keeps these for 24 hours.
     *
     * @return list<array{id: string, name: string, type: string}>
     */
    public static function recentChats(): array
    {
        $body = self::call('getUpdates', ['allowed_updates' => ['message', 'channel_post', 'my_chat_member']]);
        if (! ($body['ok'] ?? false)) {
            throw new RuntimeException('Telegram refused it: '.self::reason($body));
        }
        $chats = [];
        foreach ((array) ($body['result'] ?? []) as $update) {
            $chat = $update['message']['chat'] ?? $update['channel_post']['chat'] ?? $update['my_chat_member']['chat'] ?? null;
            if (! is_array($chat) || ! isset($chat['id'])) {
                continue;
            }
            $name = $chat['title'] ?? trim(($chat['first_name'] ?? '').' '.($chat['last_name'] ?? '')) ?: ($chat['username'] ?? '');
            $chats[(string) $chat['id']] = ['id' => (string) $chat['id'], 'name' => (string) $name, 'type' => (string) ($chat['type'] ?? '')];
        }

        return array_values($chats);
    }

    /** @return array<string, mixed> */
    private static function call(string $method, array $payload): array
    {
        if (! self::configured()) {
            throw new RuntimeException('Telegram is not set up on the server.');
        }
        $base = rtrim((string) config('services.telegram.api_base'), '/');
        try {
            // The token is part of the URL, so errors below never include the URL.
            $response = Http::timeout(10)->acceptJson()->asJson()->post("{$base}/bot".self::token()."/{$method}", $payload);
        } catch (ConnectionException) {
            throw new RuntimeException('Telegram could not be reached. Try again in a minute.');
        }

        return (array) $response->json();
    }

    private static function reason(array $body): string
    {
        return mb_substr((string) ($body['description'] ?? 'no reason given'), 0, 200);
    }

    private static function token(): string
    {
        return (string) Integrations::value('services.telegram.bot_token');
    }
}
