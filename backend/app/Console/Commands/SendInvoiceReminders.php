<?php

namespace App\Console\Commands;

use App\Models\SalesDocument;
use App\Support\BusinessDay;
use App\Support\CustomerMail;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Emails customers about overdue invoices, at most once every CRM_OVERDUE_REMINDER_DAYS per invoice.
 * Off unless CRM_OVERDUE_REMINDERS=true, so an import of old unpaid invoices never sends a burst by surprise.
 */
#[Signature('crm:invoice-reminders')]
#[Description('Email customers about overdue invoices')]
class SendInvoiceReminders extends Command
{
    public function handle(): int
    {
        if (! config('crm.overdue_reminders')) {
            $this->info('Overdue reminders are turned off (CRM_OVERDUE_REMINDERS).');

            return self::SUCCESS;
        }
        $days = max(1, (int) config('crm.overdue_reminder_days'));
        $sent = 0;
        SalesDocument::query()->receivable()->where('due_date', '<', BusinessDay::date())->where('reminders_paused', false)
            ->where(fn ($query) => $query->whereNull('last_reminded_at')->orWhere('last_reminded_at', '<=', now()->subDays($days)))
            ->orderBy('id')->limit(500)->get()
            ->each(function (SalesDocument $invoice) use (&$sent): void {
                $sent += CustomerMail::sendDocument($invoice, overdue: true);
            });
        $this->info("Sent {$sent} overdue reminders.");

        return self::SUCCESS;
    }
}
