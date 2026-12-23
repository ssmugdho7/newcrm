<?php

namespace App\Console\Commands;

use App\Models\Expense;
use App\Support\BusinessDay;
use App\Support\ExpenseInvoice;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Adds the next copy of each repeating expense that is due. Every missed date gets its own copy, because each one was money spent. The schedule
 * moves forward in the same locked transaction, so a rerun or an overlapping run never doubles an expense.
 */
#[Signature('crm:recurring-expenses')]
#[Description('Add the next copy of repeating expenses that are due')]
class CreateRecurringExpenses extends Command
{
    /** Copies of one expense in one run, in case somebody repeats an old one every day. */
    private const LIMIT = 60;

    public function handle(): int
    {
        $today = BusinessDay::today();
        $created = 0;
        foreach (Expense::query()->whereNotNull('repeat_every')->whereDate('next_repeat_on', '<=', $today->toDateString())->pluck('id') as $id) {
            $created += DB::transaction(function () use ($id, $today): int {
                $expense = Expense::query()->lockForUpdate()->find($id);
                for ($made = 0; $made < self::LIMIT && $expense?->repeats() && $expense->next_repeat_on !== null && $expense->next_repeat_on->lte($today); $made++) {
                    $on = $expense->next_repeat_on;
                    $copy = $expense->createRepeat($on);
                    if ($expense->repeat_invoice && $copy->billable && $copy->customer_account_id !== null) {
                        ExpenseInvoice::draft($copy, null);
                    }
                    $expense->repeated($on);
                }

                return $made;
            }, 3);
        }
        $this->info("Added {$created} repeating expense(s).");

        return self::SUCCESS;
    }
}
