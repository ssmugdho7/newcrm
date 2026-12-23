<?php

namespace App\Support;

use App\Models\DocumentNumberSequence;
use App\Models\Expense;
use App\Models\ProjectActivity;
use App\Models\RecordActivity;
use App\Models\SalesDocument;
use App\Models\User;
use Illuminate\Support\Str;

/** Charges one expense to its customer. */
final class ExpenseInvoice
{
    /** Makes a draft invoice of a billable expense that isn't on one yet. Call it with the expense locked. */
    public static function draft(Expense $expense, ?User $by): SalesDocument
    {
        $defaults = DocumentNumberSequence::query()->find('invoice');
        $items = [['description' => $expense->title, 'details' => $expense->spent_on->format('M j, Y'), 'quantity' => 1, 'unit_cents' => $expense->amount_cents]];
        $document = new SalesDocument;
        $document->forceFill(LineItems::values(['items' => $items]) + [
            'customer_account_id' => $expense->customer_account_id, 'project_id' => $expense->project_id, 'created_by' => $by?->id ?? $expense->recorded_by, 'kind' => 'invoice', 'status' => 'draft', 'revision' => 1,
            'title' => Str::limit($expense->title, 177), 'notes' => $defaults?->default_notes, 'terms' => $defaults?->default_terms, 'issue_date' => BusinessDay::today(),
        ])->save();
        $expense->forceFill(['billed_document_id' => $document->id])->save();
        RecordActivity::document($document, 'created', 'Created this invoice from the expense '.$expense->title, $by, $by === null ? RecordActivity::AUTOMATIC : null);
        ProjectActivity::record($expense->project_id, $by, 'project.invoiced', 'started an invoice for '.LineItems::money($document->total_cents));

        return $document;
    }
}
