<?php

namespace App\Console\Commands;

use App\Models\Alarm;
use App\Models\CrmNotification;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Rings alarms that have come due: a bell notice (and an email when the alarm asks for one),
 * then the next ring is worked out. Each alarm is claimed in a locked transaction, so
 * overlapping runs never ring twice. An alarm missed by more than an hour (the server was
 * down) is moved on without ringing.
 */
#[Signature('crm:fire-alarms')]
#[Description('Ring daily alarms that are due')]
class FireAlarms extends Command
{
    public function handle(): int
    {
        $fired = 0;
        $due = Alarm::query()->where('active', true)->whereNotNull('next_fire_at')->where('next_fire_at', '<=', now())->limit(500)->pluck('id');
        foreach ($due as $id) {
            $fired += DB::transaction(function () use ($id): int {
                $alarm = Alarm::query()->lockForUpdate()->find($id);
                if ($alarm === null || ! $alarm->active || $alarm->next_fire_at === null || $alarm->next_fire_at->isFuture()) {
                    return 0;
                }
                $stale = $alarm->next_fire_at->lessThan(now()->subHour());
                if (! $stale) {
                    $url = $alarm->task_id ? "/admin/tasks/{$alarm->task_id}" : '/admin/alarms';
                    CrmNotification::send([$alarm->user_id], null, 'alarm.due', "Alarm: {$alarm->title}", $alarm->note, $url, $alarm->email);
                    $alarm->last_fired_at = now();
                }
                $alarm->schedule();
                $alarm->save();

                return $stale ? 0 : 1;
            }, 3);
        }
        $this->info("Rang {$fired} alarm(s).");

        return self::SUCCESS;
    }
}
