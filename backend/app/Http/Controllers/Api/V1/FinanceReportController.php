<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\LedgerAccount;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\TaxRate;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Yearly finance summary. Amounts are grouped in PHP so the same code runs on
 * MySQL and SQLite; one year of rows per table is small for this business.
 */
class FinanceReportController extends Controller
{
    public function summary(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $today = BusinessDay::today();
        $input = $request->validate(['year' => ['sometimes', 'integer', 'between:2000,'.($today->year + 1)]]);
        $year = (int) ($input['year'] ?? $today->year);
        $start = CarbonImmutable::create($year)->startOfYear()->toDateString();
        $end = CarbonImmutable::create($year)->endOfYear()->toDateString();

        // Added up by day in the database: a year can have thousands of rows.
        $months = array_fill(1, 12, ['invoiced_cents' => 0, 'collected_cents' => 0, 'expenses_cents' => 0]);
        $invoices = SalesDocument::query()->where('kind', 'invoice')->where('status', 'published')
            ->whereBetween('issue_date', [$start, $end])
            ->selectRaw('issue_date, sum(total_cents) as total_cents')->groupBy('issue_date')->get();
        foreach ($invoices as $invoice) {
            $months[$invoice->issue_date->month]['invoiced_cents'] += $invoice->total_cents;
        }
        // Credit notes applied to invoices are not money received.
        $payments = SalesPayment::query()->where('method', '!=', SalesPayment::CREDIT)->whereBetween('paid_on', [$start, $end])
            ->selectRaw('paid_on, sum(amount_cents) as amount_cents')->groupBy('paid_on')->get();
        foreach ($payments as $payment) {
            $months[$payment->paid_on->month]['collected_cents'] += $payment->amount_cents;
        }
        $expenses = Expense::query()->whereBetween('spent_on', [$start, $end])
            ->selectRaw('spent_on, category, sum(amount_cents) as amount_cents')->groupBy('spent_on', 'category')->orderByRaw('min(id)')->get();
        $categories = [];
        foreach ($expenses as $expense) {
            $months[$expense->spent_on->month]['expenses_cents'] += $expense->amount_cents;
            $categories[$expense->category] = ($categories[$expense->category] ?? 0) + $expense->amount_cents;
        }
        arsort($categories);
        $names = ExpenseCategory::names();

        $aging = ['current' => 0, 'days_1_30' => 0, 'days_31_60' => 0, 'days_61_90' => 0, 'days_over_90' => 0];
        $owing = [];
        $overdueCount = 0;
        SalesDocument::query()->receivable()->with('customerAccount:id,name')
            ->get(['id', 'customer_account_id', 'due_date', 'total_cents', 'paid_cents'])
            ->each(function (SalesDocument $invoice) use ($today, &$aging, &$owing, &$overdueCount): void {
                $balance = $invoice->balanceCents();
                $late = $invoice->due_date !== null && $invoice->due_date->lt($today) ? (int) $invoice->due_date->diffInDays($today) : 0;
                $bucket = match (true) {
                    $late === 0 => 'current',
                    $late <= 30 => 'days_1_30',
                    $late <= 60 => 'days_31_60',
                    $late <= 90 => 'days_61_90',
                    default => 'days_over_90',
                };
                $aging[$bucket] += $balance;
                $overdueCount += $late > 0 ? 1 : 0;
                $key = $invoice->customer_account_id;
                $owing[$key] ??= ['id' => $key, 'name' => $invoice->customerAccount?->name, 'balance_cents' => 0, 'invoices' => 0];
                $owing[$key]['balance_cents'] += $balance;
                $owing[$key]['invoices']++;
            });
        usort($owing, fn (array $a, array $b): int => $b['balance_cents'] <=> $a['balance_cents']);

        $collected = array_sum(array_column($months, 'collected_cents'));
        $spent = array_sum(array_column($months, 'expenses_cents'));

        return response()->json(['data' => [
            'year' => $year,
            'totals' => [
                'invoiced_cents' => array_sum(array_column($months, 'invoiced_cents')),
                'collected_cents' => $collected,
                'expenses_cents' => $spent,
                'net_cents' => $collected - $spent,
                'outstanding_cents' => array_sum($aging),
                'overdue_cents' => array_sum($aging) - $aging['current'],
                'overdue_count' => $overdueCount,
            ],
            'months' => collect($months)->map(fn (array $values, int $month): array => ['month' => $month] + $values)->values(),
            'expense_categories' => collect($categories)->map(fn (int $cents, string $category): array => ['category' => $category, 'name' => $names[$category] ?? $category, 'amount_cents' => $cents])->values(),
            'aging' => $aging,
            'top_balances' => array_slice($owing, 0, 6),
        ]]);
    }

    /** Customer and project choices for linking an expense. */
    public function options(): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return response()->json(['data' => [
            'customers' => CustomerAccount::query()->orderBy('name')->limit(500)->get(['id', 'name']),
            'projects' => Project::query()->orderBy('name')->limit(500)->get(['id', 'name', 'customer_account_id']),
            'categories' => ExpenseCategory::query()->orderBy('position')->orderBy('id')->get(['key', 'name']),
            'taxes' => TaxRate::query()->whereNull('archived_at')->orderBy('name')->get()->map(fn (TaxRate $tax): array => $tax->present()),
            // Company cards first, then bank and cash accounts. Names only: balances need the accounting permission.
            'accounts' => LedgerAccount::query()->whereIn('type', Expense::PAID_WITH)->where('active', true)->orderBy('name')->get(['id', 'name', 'type'])
                ->sortBy(fn (LedgerAccount $account): int => (int) array_search($account->type, Expense::PAID_WITH, true))->values(),
        ]]);
    }
}
