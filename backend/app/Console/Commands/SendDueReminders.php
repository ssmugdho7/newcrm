<?php

namespace App\Console\Commands;

use App\Models\CrmNotification;
use App\Models\Reminder;
use App\Support\RecordSubject;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Turns reminders that have come due into bell notifications. Each reminder
 * is claimed in a locked transaction, so overlapping runs never notify twice.
 */
#[Signature('crm:send-reminders')]
#[Description('Notify staff about reminders that are due')]
class SendDueReminders extends Command
{
    public function handle(): int
    {
        $sent = 0;
        $due = Reminder::query()->whereNull('notified_at')->whereNull('done_at')->where('remind_at', '<=', now())->limit(500)->pluck('id');

        foreach ($due as $id) {
            $sent += DB::transaction(function () use ($id): int {
                $reminder = Reminder::query()->lockForUpdate()->find($id);
                if ($reminder === null || $reminder->notified_at !== null || $reminder->done_at !== null || $reminder->remind_at->isFuture()) {
                    return 0;
                }
                $name = RecordSubject::labels(collect([$reminder]))["{$reminder->subject_type}:{$reminder->subject_id}"] ?? 'a record';
                CrmNotification::send([$reminder->user_id], null, 'reminder.due', "Reminder: {$name}", $reminder->note, RecordSubject::urlFor($reminder->subject_type, $reminder->subject_id));
                $reminder->forceFill(['notified_at' => now()])->save();

                return 1;
            }, 3);
        }
        $this->info("Sent {$sent} reminder(s).");

        return self::SUCCESS;
    }
}
