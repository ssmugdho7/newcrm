<?php

namespace App\Support\Phone;

use App\Models\PhoneOptOut;
use App\Models\TextMessage;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/** Sending texts: manual ones from staff and the automatic ones an administrator turned on. */
final class Texts
{
    public const MAX_LENGTH = 1600;

    /**
     * Saves the text first, then hands it to Twilio, so a failure is visible in the conversation.
     *
     * @param  array{type: string, id: int}|null  $subject
     */
    public static function send(string $phone, string $body, ?array $subject, ?User $by, string $trigger = 'manual'): TextMessage
    {
        $text = new TextMessage;
        $text->forceFill([
            'subject_type' => $subject['type'] ?? null,
            'subject_id' => $subject['id'] ?? null,
            'user_id' => $by?->id,
            'direction' => 'outbound',
            'phone' => $phone,
            'body' => mb_substr($body, 0, self::MAX_LENGTH),
            'status' => 'queued',
            'trigger' => $trigger,
            'read_at' => now(),
        ])->save();
        if (PhoneOptOut::blocks($phone)) {
            $text->forceFill(['status' => 'failed', 'error' => 'This number replied STOP, so texts to it are blocked until it replies START.'])->save();

            return $text;
        }
        try {
            $sent = Twilio::sendText($phone, $text->body);
            $text->forceFill(['provider_sid' => $sent['sid'] ?: null, 'status' => $sent['status']])->save();
        } catch (RuntimeException $error) {
            $text->forceFill(['status' => 'failed', 'error' => mb_substr($error->getMessage(), 0, 255)])->save();
        }

        return $text;
    }

    /**
     * An automatic text, when Twilio is set up, the administrator turned this one on and the number
     * is usable. Never throws: a text must not stop an invoice from being sent.
     *
     * @param  array<string, string>  $values  merge fields
     * @param  array{type: string, id: int}|null  $subject
     */
    public static function automatic(string $trigger, ?string $rawPhone, array $values, ?array $subject = null): ?TextMessage
    {
        try {
            if (! Twilio::enabled()) {
                return null;
            }
            $setting = PhoneSettings::read()['texts'][$trigger] ?? null;
            $phone = PhoneNumber::normalize($rawPhone);
            if (! $setting || ! $setting['enabled'] || $phone === null) {
                return null;
            }
            $body = PhoneSettings::fill($setting['body'], $values);

            return $body === '' ? null : self::send($phone, $body, $subject ?? PhoneNumber::owner($phone), null, $trigger);
        } catch (\Throwable $error) {
            Log::warning('Automatic text not sent', ['trigger' => $trigger, 'error' => $error->getMessage()]);

            return null;
        }
    }
}
