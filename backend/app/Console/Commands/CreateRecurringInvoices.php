<?php

namespace App\Console\Commands;

use App\Models\SalesDocument;
use Carbon\CarbonImmutable;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Creates the next draft for each repeating invoice that is due. Each invoice
 * is handled in its own locked transaction and its schedule moves forward in
 * the same transaction, so a rerun or overlapping run never doubles a draft.
 */
#[Signature('crm:recurring-invoices')]
#[Description('Create draft invoices for repeating invoices that are due')]
class CreateRecurringInvoices extends Command
{
    public function handle(): int
    {
        $today = CarbonImmutable::today();
        $created = 0;
        $due = SalesDocument::query()->where('kind', 'invoice')->where('status', 'published')
            ->whereNotNull('recurrence')->where('next_recurs_on', '<=', $today->toDateString())->pluck('id');

        foreach ($due as $id) {
            $created += DB::transaction(function () use ($id, $today): int {
                $invoice = SalesDocument::query()->lockForUpdate()->find($id);
                if ($invoice === null || $invoice->status !== 'published' || $invoice->recurrence === null
                    || $invoice->next_recurs_on === null || $invoice->next_recurs_on->gt($today)) {
                    return 0;
                }
                $issued = $invoice->next_recurs_on;
                $invoice->copyAsDraft('invoice', $invoice->created_by, $issued);
                $invoice->forceFill(['next_recurs_on' => $invoice->advanceRecurrence($issued)])->save();

                return 1;
            }, 3);
        }
        $this->info("Created {$created} recurring invoice draft(s).");

        return self::SUCCESS;
    }
}
