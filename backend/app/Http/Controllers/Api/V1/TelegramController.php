<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/** Telegram alert settings. Administrators only: the chats receive customer names and amounts. */
class TelegramController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);

        return response()->json(['data' => $this->present()]);
    }

    public function update(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);
        $events = array_keys(TelegramAlerts::events());
        $input = $request->validate([
            'chats' => ['present', 'array', 'list', 'max:'.TelegramAlerts::MAX_CHATS],
            'chats.*.id' => ['required', 'string', 'max:40', 'distinct'],
            'chats.*.name' => ['nullable', 'string', 'max:80'],
            'events' => ['required', 'array:'.implode(',', $events)],
            'events.*' => ['required', 'boolean'],
        ]);
        $chats = [];
        foreach ($input['chats'] as $index => $chat) {
            $id = trim($chat['id']);
            if (! TelegramAlerts::validChatId($id)) {
                throw ValidationException::withMessages(["chats.{$index}.id" => 'Use the chat number (groups start with a minus sign) or a channel name such as @mychannel.']);
            }
            $chats[] = ['id' => $id, 'name' => trim((string) ($chat['name'] ?? ''))];
        }
        $settings = TelegramAlerts::settings();
        $settings['chats'] = $chats;
        foreach ($events as $event) {
            $settings['events'][$event] = (bool) ($input['events'][$event] ?? false);
        }
        TelegramAlerts::save($settings, $request->user());

        return response()->json(['data' => $this->present()]);
    }

    /** Sends a test message to one chat right away, so the administrator sees whether it works. */
    public function test(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);
        $input = $request->validate(['chat_id' => ['required', 'string', 'max:40']]);
        $chat = trim($input['chat_id']);
        if (! TelegramAlerts::validChatId($chat)) {
            throw ValidationException::withMessages(['chat_id' => 'Use the chat number or a channel name such as @mychannel.']);
        }
        abort_unless(TelegramAlerts::configured(), 409, 'Telegram is not set up on the server.');
        try {
            TelegramAlerts::send($chat, TelegramAlerts::message(config('app.name').': test alert', "Sent by {$request->user()->name}. Alerts will arrive in this chat."));
        } catch (RuntimeException $error) {
            throw ValidationException::withMessages(['chat_id' => $error->getMessage()]);
        }

        return response()->json(['data' => ['sent' => true]]);
    }

    public function recentChats(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);
        abort_unless(TelegramAlerts::configured(), 409, 'Telegram is not set up on the server.');
        try {
            return response()->json(['data' => TelegramAlerts::recentChats()]);
        } catch (RuntimeException $error) {
            throw ValidationException::withMessages(['chats' => $error->getMessage()]);
        }
    }

    /** @return array<string, mixed> */
    private function present(): array
    {
        $settings = TelegramAlerts::settings();

        return [
            'configured' => TelegramAlerts::configured(),
            'chats' => $settings['chats'],
            'events' => collect(TelegramAlerts::events())->map(fn (array $event, string $key): array => $event + ['key' => $key, 'enabled' => $settings['events'][$key]])->values(),
        ];
    }
}
