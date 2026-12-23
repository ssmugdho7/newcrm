<?php

namespace App\Console\Commands;

use App\Models\Agreement;
use App\Models\AgreementMilestone;
use App\Models\CrmNotification;
use App\Support\BusinessDay;
use App\Support\ContractList;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Tells whoever wrote a contract, the staff assigned to it and the customer's account managers that it ends within
 * 7 days, and the first two that a milestone is due. Once per date: a renewal or a new date starts over. The
 * customer gets nothing.
 */
#[Signature('crm:contract-expiry')]
#[Description('Alert staff about contracts that end soon and milestones that are due')]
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
            // Account managers may not be allowed to open a restricted contract.
            $people = [...$contract->team(), ...($contract->restricted ? [] : $contract->customerAccount?->managers->pluck('id')->all() ?? [])];
            CrmNotification::send($people, null, 'agreement.expiring', "Contract {$contract->number()} ends on {$contract->ends_on->format('M j, Y')}", $contract->title, "/admin/agreements/{$contract->id}");
        }
        $this->info("Alerted about {$contracts->count()} contracts.");

        $today = BusinessDay::today();
        $milestones = AgreementMilestone::query()->whereNull('completed_at')->whereNull('due_alerted_at')
            ->where('due_on', '<', $today->addDay()->toDateString())->where('due_on', '>=', $today->subDays(ContractList::DAYS)->toDateString())
            ->whereHas('agreement', fn ($contract) => $contract->whereNotIn('status', ['void', 'declined']))->with('agreement')->orderBy('id')->limit(500)->get();
        foreach ($milestones as $milestone) {
            $milestone->forceFill(['due_alerted_at' => now()])->saveQuietly();
            CrmNotification::send($milestone->agreement->team(), null, 'agreement.milestone', "Milestone due: {$milestone->name}", "{$milestone->agreement->number()} · {$milestone->agreement->title}", "/admin/contracts/{$milestone->agreement_id}?tab=milestones");
        }
        $this->info("Alerted about {$milestones->count()} milestones.");

        return self::SUCCESS;
    }
}
