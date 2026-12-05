<?php

namespace App\Console\Commands;

use App\Models\SupportDepartment;
use App\Support\SupportMailIntake;
use Illuminate\Console\Command;

/** Reads each department's support mailbox and turns new emails into tickets and replies. */
class FetchSupportMail extends Command
{
    protected $signature = 'crm:fetch-support-mail';

    protected $description = 'Import support emails from department mailboxes';

    public function handle(SupportMailIntake $intake): int
    {
        $departments = SupportDepartment::query()->where('mail_enabled', true)->whereNotNull('imap_host')->get()
            ->filter(fn (SupportDepartment $department): bool => $department->mailConfigured());
        if ($departments->isEmpty()) {
            $this->info('No department collects email.');

            return self::SUCCESS;
        }
        foreach ($departments as $department) {
            $counts = $intake->fetch($department);
            $summary = $counts === [] ? 'no new mail' : collect($counts)->map(fn (int $count, string $outcome): string => "{$count} {$outcome}")->implode(', ');
            $this->line("{$department->name}: ".($department->mail_error ? 'failed: '.$department->mail_error : $summary));
        }

        return self::SUCCESS;
    }
}
