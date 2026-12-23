<?php

namespace App\Console\Commands;

use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Support\ContractList;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Tells the staff member who wrote a contract, and the customer's account managers, that it ends within 7 days.
 * Once per end date: a renewal starts over. The customer gets nothing.
 */
#[Signature('crm:contract-expiry')]
#[Description('Alert staff about contracts that end soon')]
class AlertExpiringContracts extends Command
{
    public function handle(): int
    {
        $query = Agreement::query()->where('kind', 'contract')->whereNull('expiry_alerted_at')->with('customerAccount.managers:id');
        ContractList::state($query, 'expiring');
        $contracts = $query->orderBy('id')->limit(500)->get();
        foreach ($contracts as $contract) {
            // Saved first, so a failing email can't repeat the alert every day.
            $contract->forceFill(['expiry_alerted_at' => now()])->saveQuietly();
            $people = [$contract->created_by, ...($contract->customerAccount?->managers->pluck('id')->all() ?? [])];
            CrmNotification::send($people, null, 'agreement.expiring', "Contract {$contract->number()} ends on {$contract->ends_on->format('M j, Y')}", $contract->title, "/admin/agreements/{$contract->id}");
        }
        $this->info("Alerted about {$contracts->count()} contracts.");

        return self::SUCCESS;
    }
}
