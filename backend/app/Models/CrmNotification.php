<?php

namespace App\Models;

use App\Notifications\CrmAlert;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

/** In-app notices shown under the bell in the staff workspace, also emailed unless the person turned that off. */
class CrmNotification extends Model
{
    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return ['read_at' => 'datetime', 'created_at' => 'datetime'];
    }

    /**
     * Notify each user once, skipping whoever caused it.
     *
     * @param  iterable<int>  $userIds
     */
    public static function send(iterable $userIds, ?User $actor, string $kind, string $title, ?string $body = null, ?string $url = null, bool $email = true): void
    {
        $now = now();
        $rows = collect($userIds)->map(fn ($id): int => (int) $id)->unique()
            ->reject(fn (int $id): bool => $actor !== null && $id === $actor->id)
            ->map(fn (int $id): array => [
                'user_id' => $id,
                'kind' => $kind,
                'title' => Str::limit($title, 197),
                'body' => $body === null ? null : Str::limit($body, 297),
                'url' => $url,
                'created_at' => $now,
            ])->values()->all();
        if ($rows !== []) {
            self::query()->insert($rows);
            if (! $email) {
                return;
            }
            // The same notice by email, for active staff who keep email notifications on.
            $recipients = User::query()->whereIn('id', array_column($rows, 'user_id'))->whereIn('role', ['admin', 'staff'])
                ->whereNull('disabled_at')->where('email_notifications', true)->get();
            Notification::send($recipients, new CrmAlert(Str::limit($title, 197), $body === null ? null : Str::limit($body, 297), $url));
        }
    }
}
