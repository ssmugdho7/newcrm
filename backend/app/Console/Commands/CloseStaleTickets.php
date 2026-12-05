<?php

namespace App\Console\Commands;

use App\Enums\SupportTicketStatus;
use App\Models\SupportTicket;
use Illuminate\Console\Command;

/** Closes tickets that have been waiting on the customer for CRM_TICKET_AUTO_CLOSE_DAYS (legacy auto-close). */
class CloseStaleTickets extends Command
{
    protected $signature = 'crm:close-stale-tickets';

    protected $description = 'Close support tickets that have waited on the customer too long';

    public function handle(): int
    {
        $days = (int) config('crm.ticket_auto_close_days');
        if ($days < 1) {
            $this->info('Auto-close is off (CRM_TICKET_AUTO_CLOSE_DAYS is 0).');

            return self::SUCCESS;
        }
        $closed = SupportTicket::query()->where('status', SupportTicketStatus::AwaitingCustomer)
            ->where('updated_at', '<', now()->subDays($days))
            ->update(['status' => SupportTicketStatus::Closed->value, 'updated_at' => now()]);
        $this->info("Closed {$closed} ticket(s) with no customer reply in {$days} days.");

        return self::SUCCESS;
    }
}
