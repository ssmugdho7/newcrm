<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\LedgerAccount;
use App\Models\LedgerBudget;
use App\Models\LedgerBudgetLine;
use App\Support\BusinessDay;
use App\Support\Ledger\AccountTypes;
use App\Support\Ledger\LedgerReports;
use App\Support\Ledger\LedgerSettings;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Budgets: twelve monthly amounts per income and expense account for one financial year, shown
 * against what actually happened. Reading needs accounting.view; changes need accounting.manage.
 */
class LedgerBudgetController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $budgets = LedgerBudget::query()->with('lines.account:id,type')->orderByDesc('year_start')->orderBy('name')->get();

        return response()->json(['data' => $budgets->map(function (LedgerBudget $budget): array {
            $totals = ['income' => 0, 'expense' => 0];
            foreach ($budget->lines as $line) {
                $group = AccountTypes::group((string) $line->account?->type);
                if (isset($totals[$group])) {
                    $totals[$group] += array_sum($line->amounts);
                }
            }

            return $this->summary($budget) + ['income_cents' => $totals['income'], 'expense_cents' => $totals['expense']];
        })->all(), 'meta' => ['current_year' => LedgerSettings::yearStart(BusinessDay::today())->year]]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $input = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'year' => ['required', 'integer', 'between:1990,2100'],
            'fill' => ['sometimes', Rule::in(['blank', 'last_year'])],
        ]);
        $start = $this->yearStart((int) $input['year']);
        $name = trim($input['name']);
        if (LedgerBudget::query()->whereDate('year_start', $start->toDateString())->where('name', $name)->exists()) {
            throw ValidationException::withMessages(['name' => 'A budget with this name already covers that year.']);
        }
        $budget = DB::transaction(function () use ($request, $input, $start, $name): LedgerBudget {
            $budget = LedgerBudget::query()->create(['name' => $name, 'year_start' => $start->toDateString(), 'created_by' => $request->user()->id]);
            if (($input['fill'] ?? 'blank') === 'last_year') {
                $actuals = $this->actuals($start->subYear(), LedgerSettings::current()['basis']);
                foreach ($actuals as $account => $amounts) {
                    if (array_sum(array_map('abs', $amounts)) > 0) {
                        $budget->lines()->create(['ledger_account_id' => $account, 'amounts' => array_map(fn (int $cents): int => max(0, $cents), $amounts)]);
                    }
                }
            }

            return $budget;
        });

        return response()->json(['data' => $this->summary($budget)], 201);
    }

    public function show(Request $request, int $budget): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $input = $request->validate(['basis' => ['nullable', Rule::in(LedgerSettings::BASES)]]);
        $record = LedgerBudget::query()->with('lines')->findOrFail($budget);
        $basis = $input['basis'] ?? LedgerSettings::current()['basis'];
        $actuals = $this->actuals($record->year_start, $basis);
        $planned = $record->lines->keyBy('ledger_account_id');
        $zero = array_fill(0, 12, 0);
        $rows = LedgerReports::accounts()->filter(fn (LedgerAccount $account): bool => in_array(AccountTypes::group($account->type), ['income', 'expense'], true)
            && ($account->active || $planned->has($account->id) || isset($actuals[$account->id])))
            ->map(function (LedgerAccount $account) use ($planned, $actuals, $zero): array {
                $amounts = array_map('intval', $planned->get($account->id)?->amounts ?? $zero);
                $actual = $actuals[$account->id] ?? $zero;

                return [
                    'id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type, 'group' => AccountTypes::group($account->type), 'active' => $account->active,
                    'amounts' => $amounts, 'actuals' => $actual, 'budget_cents' => array_sum($amounts), 'actual_cents' => array_sum($actual),
                ];
            })->values();

        return response()->json(['data' => $this->summary($record) + [
            'basis' => $basis,
            'months' => array_map(fn (int $index): string => $record->year_start->addMonths($index)->format('Y-m'), range(0, 11)),
            'rows' => $rows->all(),
        ]]);
    }

    public function update(Request $request, int $budget): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerBudget::query()->findOrFail($budget);
        $input = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'amounts' => ['sometimes', 'array', 'max:500'],
            'amounts.*' => ['array', 'size:12'],
            'amounts.*.*' => ['integer', 'between:0,99999999999'],
        ], ['amounts.*.size' => 'Each account needs twelve monthly amounts.', 'amounts.*.*.between' => 'Use amounts of zero or more.']);
        if (isset($input['name'])) {
            $name = trim($input['name']);
            if ($name === '' || LedgerBudget::query()->whereDate('year_start', $record->year_start->toDateString())->where('name', $name)->whereKeyNot($record->id)->exists()) {
                throw ValidationException::withMessages(['name' => $name === '' ? 'Name the budget.' : 'A budget with this name already covers that year.']);
            }
            $record->name = $name;
        }
        $amounts = $input['amounts'] ?? [];
        $types = LedgerAccount::query()->whereIn('id', array_map('intval', array_keys($amounts)))->pluck('type', 'id');
        foreach (array_keys($amounts) as $account) {
            if (! isset($types[(int) $account]) || ! in_array(AccountTypes::group((string) $types[(int) $account]), ['income', 'expense'], true)) {
                throw ValidationException::withMessages(['amounts' => 'Budgets cover income and expense accounts only.']);
            }
        }
        DB::transaction(function () use ($record, $amounts): void {
            $record->save();
            foreach ($amounts as $account => $months) {
                $months = array_map('intval', array_values($months));
                if (array_sum($months) === 0) {
                    LedgerBudgetLine::query()->where('ledger_budget_id', $record->id)->where('ledger_account_id', (int) $account)->delete();
                } else {
                    LedgerBudgetLine::query()->updateOrCreate(['ledger_budget_id' => $record->id, 'ledger_account_id' => (int) $account], ['amounts' => $months]);
                }
            }
            $record->touch();
        });

        return response()->json(['data' => $this->summary($record->fresh())]);
    }

    public function destroy(int $budget): Response
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        LedgerBudget::query()->findOrFail($budget)->delete();

        return response()->noContent();
    }

    // ----- Helpers ------------------------------------------------------------------------

    /** The first day of the financial year that starts in the given calendar year. */
    private function yearStart(int $year): CarbonImmutable
    {
        return CarbonImmutable::create($year, LedgerSettings::current()['year_start_month'], 1)->startOfDay();
    }

    /**
     * What each income and expense account did in each month of the year, income as a positive
     * amount. Months that haven't started are zero.
     *
     * @return array<int, list<int>>
     */
    private function actuals(CarbonImmutable $start, string $basis): array
    {
        $today = BusinessDay::today();
        $types = LedgerAccount::query()->pluck('type', 'id');
        $result = [];
        for ($month = 0; $month < 12; $month++) {
            $from = $start->addMonths($month);
            if ($from->gt($today)) {
                break;
            }
            foreach (LedgerReports::netByAccount($from->toDateString(), $from->endOfMonth()->toDateString(), $basis) as $account => $net) {
                $group = AccountTypes::group((string) ($types[$account] ?? ''));
                if (! in_array($group, ['income', 'expense'], true) || $net === 0) {
                    continue;
                }
                $result[$account] ??= array_fill(0, 12, 0);
                $result[$account][$month] = $group === 'income' ? -$net : $net;
            }
        }

        return $result;
    }

    /** @return array<string, mixed> */
    private function summary(LedgerBudget $budget): array
    {
        return [
            'id' => $budget->id, 'name' => $budget->name, 'year_start' => $budget->year_start->toDateString(),
            'year_end' => $budget->year_start->addYear()->subDay()->toDateString(), 'updated_at' => $budget->updated_at?->toIso8601String(),
        ];
    }
}
