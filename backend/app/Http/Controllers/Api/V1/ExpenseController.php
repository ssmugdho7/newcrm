<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Project;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ExpenseController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate([
            'category' => ['nullable', 'string', Rule::in(Expense::CATEGORIES)],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'project' => ['nullable', 'integer', 'min:1'],
            'paid_with' => ['nullable', 'integer', 'min:1'],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = Expense::query()
            ->when($input['category'] ?? null, fn ($q, $category) => $q->where('category', $category))
            ->when($input['from'] ?? null, fn ($q, $from) => $q->where('spent_on', '>=', $from))
            ->when($input['to'] ?? null, fn ($q, $to) => $q->where('spent_on', '<=', $to))
            ->when($input['customer'] ?? null, fn ($q, $customer) => $q->where('customer_account_id', $customer))
            ->when($input['project'] ?? null, fn ($q, $project) => $q->where('project_id', $project))
            ->when($input['paid_with'] ?? null, fn ($q, $account) => $q->where('paid_from_account_id', $account))
            ->when(filled($input['q'] ?? null), function ($q) use ($input) {
                $term = '%'.$input['q'].'%';
                $q->where(fn ($inner) => $inner->where('title', 'like', $term)->orWhere('vendor', 'like', $term));
            });
        $total = (int) (clone $query)->sum('amount_cents');
        $page = $query->with(['customerAccount:id,name', 'project:id,name', 'recorder:id,name', 'paidFrom:id,name,number,type'])
            ->orderByDesc('spent_on')->orderByDesc('id')->paginate(25)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (Expense $expense): array => $this->present($expense)),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'total_cents' => $total],
            'categories' => Expense::CATEGORIES,
        ]);
    }

    public function show(int $expense): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return response()->json(['data' => $this->present(Expense::with(['customerAccount:id,name', 'project:id,name', 'recorder:id,name', 'paidFrom:id,name,number,type'])->findOrFail($expense))]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $expense = new Expense;
        $expense->forceFill($this->values($request) + ['recorded_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($expense->load(['customerAccount:id,name', 'project:id,name', 'recorder:id,name', 'paidFrom:id,name,number,type']))], 201);
    }

    public function update(Request $request, int $expense): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = Expense::findOrFail($expense);
        $record->forceFill($this->values($request, $record))->save();

        return response()->json(['data' => $this->present($record->load(['customerAccount:id,name', 'project:id,name', 'recorder:id,name', 'paidFrom:id,name,number,type']))]);
    }

    public function destroy(Request $request, int $expense): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        Expense::findOrFail($expense)->moveToTrash($request->user());

        return response()->noContent();
    }

    private function values(Request $request, ?Expense $current = null): array
    {
        $input = $request->validate([
            'category' => ['required', 'string', Rule::in(Expense::CATEGORIES)],
            'title' => ['required', 'string', 'max:160'],
            'vendor' => ['nullable', 'string', 'max:120'],
            'amount_cents' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'spent_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:+1 year', 'after:2000-01-01'],
            'billable' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:3000'],
            'customer_account_id' => ['nullable', 'integer', 'exists:customer_accounts,id'],
            'project_id' => ['nullable', 'integer', 'exists:projects,id'],
            // The company card or account it was paid with; one switched off since may stay.
            'paid_from_account_id' => ['sometimes', 'nullable', 'integer', Rule::exists('ledger_accounts', 'id')->whereIn('type', Expense::PAID_WITH)
                ->where(fn ($query) => $query->where('active', true)->orWhere('id', $current?->paid_from_account_id))],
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

        return [
            'category' => $input['category'],
            'title' => trim($input['title']),
            'vendor' => filled($input['vendor'] ?? null) ? trim($input['vendor']) : null,
            'amount_cents' => $input['amount_cents'],
            'spent_on' => $input['spent_on'],
            'billable' => (bool) ($input['billable'] ?? false),
            'notes' => $input['notes'] ?? null,
            'customer_account_id' => $customer,
            'project_id' => $project,
            ...(array_key_exists('paid_from_account_id', $input) ? ['paid_from_account_id' => $input['paid_from_account_id']] : []),
        ];
    }

    private function present(Expense $expense): array
    {
        return [
            'id' => $expense->id,
            'category' => $expense->category,
            'title' => $expense->title,
            'vendor' => $expense->vendor,
            'amount_cents' => $expense->amount_cents,
            'spent_on' => $expense->spent_on->toDateString(),
            'billable' => $expense->billable,
            'notes' => $expense->notes,
            'customer' => $expense->customerAccount ? ['id' => $expense->customerAccount->id, 'name' => $expense->customerAccount->name] : null,
            'project' => $expense->project ? ['id' => $expense->project->id, 'name' => $expense->project->name] : null,
            'paid_from' => $expense->paidFrom ? ['id' => $expense->paidFrom->id, 'name' => $expense->paidFrom->name, 'type' => $expense->paidFrom->type] : null,
            'recorded_by' => $expense->recorder?->name,
        ];
    }
}
