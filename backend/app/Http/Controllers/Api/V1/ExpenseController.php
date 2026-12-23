<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CustomerFile;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\Project;
use App\Support\ExpenseList;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ExpenseController extends Controller
{
    public const RELATIONS = ['customerAccount:id,name', 'project:id,name', 'recorder:id,name', 'paidFrom:id,name,number,type', 'billedDocument:id,kind,status,number', 'files:id,expense_id,name', 'recurringParent:id,title'];

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(ExpenseList::rules() + ['page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', 'integer', 'between:1,500']]);
        $query = Expense::query();
        ExpenseList::apply($query, $input);
        $total = (int) (clone $query)->sum('amount_cents');
        ExpenseList::sort($query, $input);
        $page = $query->with(self::RELATIONS)->paginate($input['per_page'] ?? 25)->withQueryString();
        $names = ExpenseCategory::names();

        return response()->json([
            'data' => collect($page->items())->map(fn (Expense $expense): array => self::present($expense, $names)),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'total_cents' => $total],
        ]);
    }

    public function show(int $expense): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = Expense::query()->with(self::RELATIONS)->withCount('repeatsMade')->findOrFail($expense);

        return $this->one($record);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $expense = new Expense;
        $this->fill($expense, $request);
        $expense->forceFill(['recorded_by' => $request->user()->id])->save();

        return $this->one($expense)->setStatusCode(201);
    }

    public function update(Request $request, int $expense): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = DB::transaction(function () use ($request, $expense): Expense {
            $record = Expense::query()->lockForUpdate()->findOrFail($expense);
            $this->fill($record, $request);
            $record->save();

            return $record;
        });

        return $this->one($record);
    }

    public function destroy(Request $request, int $expense): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        Expense::findOrFail($expense)->moveToTrash($request->user());

        return response()->noContent();
    }

    private function one(Expense $expense): JsonResponse
    {
        return response()->json(['data' => self::present($expense->load(self::RELATIONS)->loadCount('repeatsMade'), ExpenseCategory::names())]);
    }

    private function fill(Expense $expense, Request $request): void
    {
        $input = $request->validate([
            'category' => ['required', 'string', Rule::exists('expense_categories', 'key')],
            'title' => ['required', 'string', 'max:160'],
            'vendor' => ['nullable', 'string', 'max:120'],
            'amount_cents' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'spent_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:+1 year', 'after:2000-01-01'],
            'billable' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:3000'],
            'reference' => ['sometimes', 'nullable', 'string', 'max:100'],
            'payment_method' => ['sometimes', 'nullable', Rule::in(Expense::METHODS)],
            'customer_account_id' => ['nullable', 'integer', 'exists:customer_accounts,id'],
            'project_id' => ['nullable', 'integer', 'exists:projects,id'],
            // The company card or account it was paid with; one switched off since may stay.
            'paid_from_account_id' => ['sometimes', 'nullable', 'integer', Rule::exists('ledger_accounts', 'id')->whereIn('type', Expense::PAID_WITH)
                ->where(fn ($query) => $query->where('active', true)->orWhere('id', $expense->paid_from_account_id))],
            // The amount already has the taxes in it, unless tax_included is false.
            'taxes' => ['sometimes', 'array', 'list', 'max:2'],
            'taxes.*.name' => ['required', 'string', 'max:60'],
            'taxes.*.rate_milli' => ['required', 'integer', 'between:0,100000'],
            'tax_included' => ['sometimes', 'boolean'],
            'repeat_every' => ['nullable', 'integer', 'between:1,365'],
            'repeat_unit' => ['nullable', 'required_with:repeat_every', Rule::in(['day', 'week', 'month', 'year'])],
            'repeat_cycles' => ['nullable', 'integer', 'between:1,500'],
            'repeat_invoice' => ['sometimes', 'boolean'],
        ]);
        $customer = $input['customer_account_id'] ?? null;
        $project = $input['project_id'] ?? null;
        if ($project !== null) {
            $projectCustomer = Project::whereKey($project)->value('customer_account_id');
            if ($customer !== null && $projectCustomer !== null && (int) $projectCustomer !== (int) $customer) {
                throw ValidationException::withMessages(['project_id' => 'Choose a project that belongs to this customer.']);
            }
            $customer ??= $projectCustomer;
        }
        $billable = (bool) ($input['billable'] ?? false);
        // What a customer was charged for stays as it is on the invoice.
        if ($expense->exists && $expense->invoice() !== null && (! $billable || (int) $customer !== (int) $expense->customer_account_id)) {
            throw ValidationException::withMessages(['billable' => 'This expense is on an invoice. Take it off the invoice before you change its customer or make it not billable.']);
        }
        $invoices = (bool) ($input['repeat_invoice'] ?? $expense->repeat_invoice ?? false) && isset($input['repeat_every']);
        if ($invoices && (! $billable || $customer === null)) {
            throw ValidationException::withMessages(['repeat_invoice' => 'Choose a customer and mark the expense as billable to invoice each repeat.']);
        }
        $before = $expense->spent_on?->toDateString();
        $expense->forceFill([
            'category' => $input['category'],
            'title' => trim($input['title']),
            'vendor' => filled($input['vendor'] ?? null) ? trim($input['vendor']) : null,
            'spent_on' => $input['spent_on'],
            'billable' => $billable,
            'notes' => $input['notes'] ?? null,
            'customer_account_id' => $customer,
            'project_id' => $project,
            ...array_intersect_key($input, array_flip(['paid_from_account_id', 'reference', 'payment_method'])),
            ...self::amounts($input['amount_cents'], $input['taxes'] ?? $expense->taxes ?? [], (bool) ($input['tax_included'] ?? true)),
        ]);
        if (array_key_exists('repeat_every', $input)) {
            $expense->setRepeat($input, CarbonImmutable::parse($input['spent_on']), $before !== $input['spent_on']);
            $expense->repeat_invoice = $invoices;
        }
    }

    /**
     * The total that was paid, and the tax in it.
     *
     * @param  list<array{name: string, rate_milli: int}>  $taxes
     * @return array{amount_cents: int, tax_cents: int, taxes: ?list<array{name: string, rate_milli: int}>}
     */
    public static function amounts(int $cents, array $taxes, bool $included): array
    {
        $taxes = array_map(fn (array $tax): array => ['name' => trim($tax['name']), 'rate_milli' => (int) $tax['rate_milli']], $taxes);
        // Rates are in thousandths of a percent: 8.875% is 8875.
        $rate = array_sum(array_column($taxes, 'rate_milli'));
        $tax = $included ? $cents - (int) round($cents * 100_000 / (100_000 + $rate)) : (int) round($cents * $rate / 100_000);

        return ['amount_cents' => $included ? $cents : $cents + $tax, 'tax_cents' => $tax, 'taxes' => $taxes ?: null];
    }

    /** @param array<string, string> $names */
    public static function present(Expense $expense, array $names): array
    {
        $invoice = $expense->invoice();

        return [
            'id' => $expense->id,
            'category' => $expense->category,
            'category_name' => $names[$expense->category] ?? $expense->category,
            'title' => $expense->title,
            'vendor' => $expense->vendor,
            'amount_cents' => $expense->amount_cents,
            'tax_cents' => $expense->tax_cents ?? 0,
            'taxes' => $expense->taxes ?? [],
            'spent_on' => $expense->spent_on->toDateString(),
            'billable' => $expense->billable,
            'notes' => $expense->notes,
            'reference' => $expense->reference,
            'payment_method' => $expense->payment_method,
            'customer' => $expense->customerAccount ? ['id' => $expense->customerAccount->id, 'name' => $expense->customerAccount->name] : null,
            'project' => $expense->project ? ['id' => $expense->project->id, 'name' => $expense->project->name] : null,
            'paid_from' => $expense->paidFrom ? ['id' => $expense->paidFrom->id, 'name' => $expense->paidFrom->name, 'type' => $expense->paidFrom->type] : null,
            'recorded_by' => $expense->recorder?->name,
            'invoice' => $invoice ? ['id' => $invoice->id, 'number' => $invoice->number(), 'status' => $invoice->status] : null,
            'receipts' => $expense->files->map(fn (CustomerFile $file): array => ['id' => $file->id, 'name' => $file->name])->values(),
            'repeat' => $expense->repeats() ? ['every' => $expense->repeat_every, 'unit' => $expense->repeat_unit, 'cycles' => $expense->repeat_cycles, 'made' => $expense->repeat_count ?? 0,
                'next_on' => $expense->next_repeat_on?->toDateString(), 'invoice' => (bool) $expense->repeat_invoice] : null,
            'repeats_made' => (int) ($expense->repeats_made_count ?? 0),
            'parent' => $expense->recurringParent ? ['id' => $expense->recurringParent->id, 'title' => $expense->recurringParent->title] : null,
        ];
    }
}
