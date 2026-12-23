<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Project;
use App\Models\PurchaseOrder;
use App\Models\Vendor;
use App\Models\VendorBill;
use App\Models\VendorBillPayment;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Bills from subcontractors and suppliers, and the payments made against them (purchasing.view to read, purchasing.manage to write). */
class VendorBillController extends Controller
{
    private const FILTERS = ['open', 'overdue', 'unpaid', 'partly_paid', 'paid', 'void'];

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $input = $request->validate([
            'state' => ['nullable', Rule::in(self::FILTERS)],
            'vendor' => ['nullable', 'integer'],
            'project' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = VendorBill::query()->with(['vendor:id,name,type', 'project:id,name']);
        foreach (['vendor' => 'vendor_id', 'project' => 'project_id'] as $param => $column) {
            if (isset($input[$param])) {
                $query->where($column, $input[$param]);
            }
        }
        if (isset($input['state'])) {
            $this->whereState($query, $input['state']);
        }
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $query->where(fn (Builder $inner) => $inner->where('title', 'like', $term)->orWhere('number', 'like', $term)
                ->orWhereHas('vendor', fn (Builder $vendor) => $vendor->where('name', 'like', $term)));
        }
        $page = $query->orderByRaw('voided_at is not null')->orderByRaw('paid_cents >= amount_cents')
            ->orderByRaw('due_on is null')->orderBy('due_on')->latest('id')->paginate(20)->withQueryString();
        $open = VendorBill::query()->whereNull('voided_at')->whereColumn('paid_cents', '<', 'amount_cents');

        return response()->json([
            'data' => collect($page->items())->map(fn (VendorBill $bill) => $this->present($bill, false))->all(),
            'meta' => [
                'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'owed_cents' => (int) (clone $open)->sum(DB::raw('amount_cents - paid_cents')),
                'overdue_cents' => (int) (clone $open)->where('due_on', '<', BusinessDay::date())->sum(DB::raw('amount_cents - paid_cents')),
            ],
        ]);
    }

    /** Vendors, open projects and recent orders for the bill form. */
    public function options(): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);

        return response()->json(['data' => [
            'vendors' => Vendor::query()->where('active', true)->orderBy('name')->limit(1000)->get(['id', 'name', 'type']),
            'projects' => Project::query()->whereNotIn('status', Project::CLOSED)->orderBy('name')->limit(1000)->get(['id', 'name']),
            'orders' => PurchaseOrder::query()->whereIn('status', ['sent', 'received'])->latest('id')->limit(300)->get(['id', 'number', 'title', 'vendor_id', 'project_id', 'total_cents'])
                ->map(fn (PurchaseOrder $order) => ['id' => $order->id, 'number' => $order->number(), 'title' => $order->title, 'vendor_id' => $order->vendor_id, 'project_id' => $order->project_id, 'total_cents' => $order->total_cents]),
            'methods' => VendorBillPayment::METHODS,
        ]]);
    }

    public function show(int $bill): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);

        return response()->json(['data' => $this->present($this->load($bill), true)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $bill = new VendorBill;
        $bill->forceFill($this->values($request) + ['paid_cents' => 0, 'revision' => 1, 'created_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($this->load($bill->id), true)], 201);
    }

    public function update(Request $request, int $bill): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        $values = $this->values($request);
        DB::transaction(function () use ($bill, $revision, $values): void {
            $record = $this->lock($bill, $revision);
            abort_if($record->voided_at !== null, 409, 'A void bill cannot be edited.');
            abort_if($record->paid_cents > 0 || $record->booked(), 409, 'Remove its payments and expense before editing this bill.');
            $record->forceFill($values + ['revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($bill), true)]);
    }

    /** void (no payments yet) or reopen a void bill. */
    public function transition(Request $request, int $bill): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'action' => ['required', Rule::in(['void', 'reopen'])]]);
        DB::transaction(function () use ($bill, $input): void {
            $record = $this->lock($bill, (int) $input['revision']);
            if ($input['action'] === 'void') {
                abort_if($record->voided_at !== null, 409, 'This bill is already void.');
                abort_if($record->paid_cents > 0 || $record->booked(), 409, 'Remove its payments and expense before voiding this bill.');
                $record->forceFill(['voided_at' => now()]);
            } else {
                abort_if($record->voided_at === null, 409, 'This bill is not void.');
                $record->forceFill(['voided_at' => null]);
            }
            $record->forceFill(['revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($bill), true)]);
    }

    public function pay(Request $request, int $bill): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'amount_cents' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'paid_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'method' => ['required', Rule::in(VendorBillPayment::METHODS)],
            'reference' => ['nullable', 'string', 'max:120'],
        ]);
        DB::transaction(function () use ($request, $bill, $input): void {
            $record = $this->lock($bill, (int) $input['revision']);
            abort_if($record->voided_at !== null, 409, 'A void bill cannot be paid.');
            if ($input['amount_cents'] > $record->balanceCents()) {
                throw ValidationException::withMessages(['amount_cents' => 'The payment is more than the balance due.']);
            }
            $payment = new VendorBillPayment;
            $payment->forceFill([
                'vendor_bill_id' => $record->id, 'amount_cents' => $input['amount_cents'], 'paid_on' => $input['paid_on'],
                'method' => $input['method'], 'reference' => $input['reference'] ?? null, 'recorded_by' => $request->user()->id,
            ])->save();
            $record->forceFill(['paid_cents' => $record->paid_cents + $input['amount_cents'], 'revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($bill), true)], 201);
    }

    public function destroyPayment(Request $request, int $bill, int $payment): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        $this->confirm($request, 'Type DELETE exactly to remove this payment.');
        DB::transaction(function () use ($bill, $payment, $revision): void {
            $record = $this->lock($bill, $revision);
            $row = VendorBillPayment::query()->where('vendor_bill_id', $record->id)->findOrFail($payment);
            $row->delete();
            $record->forceFill(['paid_cents' => max(0, $record->paid_cents - $row->amount_cents), 'revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($bill), true)]);
    }

    /** Books the bill as one job cost, once. Not when its order was already booked. */
    public function recordExpense(Request $request, int $bill): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'billable' => ['sometimes', 'boolean']]);
        DB::transaction(function () use ($request, $bill, $input): void {
            $record = $this->lock($bill, (int) $input['revision']);
            abort_if($record->voided_at !== null, 409, 'A void bill cannot be recorded as an expense.');
            abort_if($record->booked(), 409, 'This bill is already recorded as an expense.');
            abort_if($record->order !== null && $record->order->booked(), 409, 'Its purchase order is already recorded as an expense.');
            $vendor = $record->vendor;
            $expense = new Expense;
            $expense->forceFill([
                'category' => $vendor?->type === 'subcontractor' ? 'subcontractor' : 'materials',
                'title' => mb_substr(($record->number ? 'Bill '.$record->number.' · ' : '').$record->title, 0, 160),
                'vendor' => $vendor ? mb_substr($vendor->name, 0, 120) : null,
                'vendor_id' => $vendor?->id,
                'amount_cents' => $record->amount_cents,
                'spent_on' => $record->billed_on->toDateString(),
                'billable' => (bool) ($input['billable'] ?? false),
                'project_id' => $record->project_id,
                'customer_account_id' => $record->project?->customer_account_id,
                'recorded_by' => $request->user()->id,
            ])->save();
            $record->forceFill(['expense_id' => $expense->id, 'revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($bill), true)]);
    }

    public function destroy(Request $request, int $bill): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        $this->confirm($request, 'Type DELETE exactly to delete this bill.');
        DB::transaction(function () use ($request, $bill, $revision): void {
            $record = $this->lock($bill, $revision);
            abort_if($record->paid_cents > 0 || $record->booked(), 409, 'Remove its payments and expense before deleting this bill.');
            $record->forceFill(['revision' => $record->revision + 1]);
            $record->moveToTrash($request->user());
        }, 3);

        return response()->noContent();
    }

    private function confirm(Request $request, string $message): void
    {
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => $message]);
        }
    }

    private function whereState(Builder $query, string $state): void
    {
        match ($state) {
            'void' => $query->whereNotNull('voided_at'),
            'paid' => $query->whereNull('voided_at')->whereColumn('paid_cents', '>=', 'amount_cents'),
            'partly_paid' => $query->whereNull('voided_at')->where('paid_cents', '>', 0)->whereColumn('paid_cents', '<', 'amount_cents'),
            'unpaid' => $query->whereNull('voided_at')->where('paid_cents', 0)->where('amount_cents', '>', 0),
            'open' => $query->whereNull('voided_at')->whereColumn('paid_cents', '<', 'amount_cents'),
            'overdue' => $query->whereNull('voided_at')->whereColumn('paid_cents', '<', 'amount_cents')->where('due_on', '<', BusinessDay::date()),
        };
    }

    private function load(int $id): VendorBill
    {
        return VendorBill::query()->with(['vendor', 'project:id,name,customer_account_id', 'order:id,number,title,expense_id', 'order.expense:id', 'expense:id,title', 'creator:id,name', 'payments.recorder:id,name'])->findOrFail($id);
    }

    private function lock(int $id, int $revision): VendorBill
    {
        $record = VendorBill::query()->with(['vendor', 'project:id,customer_account_id', 'order:id,expense_id', 'order.expense:id', 'expense:id'])->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This bill has changed. Refresh before trying again.');

        return $record;
    }

    private function values(Request $request): array
    {
        $input = $request->validate([
            'vendor_id' => ['required', 'integer', Rule::exists('vendors', 'id')->whereNull('deleted_at')],
            'project_id' => ['nullable', 'integer', Rule::exists('projects', 'id')->whereNull('deleted_at')],
            'purchase_order_id' => ['nullable', 'integer', Rule::exists('purchase_orders', 'id')->whereNull('deleted_at')],
            'number' => ['nullable', 'string', 'max:60'],
            'title' => ['required', 'string', 'max:180'],
            'amount_cents' => ['required', 'integer', 'min:0', 'max:100000000000'],
            'billed_on' => ['required', 'date_format:Y-m-d'],
            'due_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:billed_on'],
            'notes' => ['nullable', 'string', 'max:3000'],
        ]);
        $order = isset($input['purchase_order_id']) ? PurchaseOrder::query()->find($input['purchase_order_id']) : null;
        if ($order !== null && $order->vendor_id !== (int) $input['vendor_id']) {
            throw ValidationException::withMessages(['purchase_order_id' => 'Choose an order from the same vendor.']);
        }

        return [
            'vendor_id' => (int) $input['vendor_id'],
            'project_id' => $input['project_id'] ?? $order?->project_id,
            'purchase_order_id' => $order?->id,
            'number' => filled($input['number'] ?? null) ? trim($input['number']) : null,
            'title' => $input['title'],
            'amount_cents' => (int) $input['amount_cents'],
            'billed_on' => $input['billed_on'],
            'due_on' => $input['due_on'] ?? null,
            'notes' => $input['notes'] ?? null,
        ];
    }

    /** @return array<string, mixed> */
    public static function summary(VendorBill $bill): array
    {
        return [
            'id' => $bill->id, 'number' => $bill->number, 'title' => $bill->title, 'state' => $bill->state(),
            'amount_cents' => $bill->amount_cents, 'paid_cents' => $bill->paid_cents, 'balance_cents' => $bill->balanceCents(),
            'billed_on' => $bill->billed_on->toDateString(), 'due_on' => $bill->due_on?->toDateString(), 'overdue' => $bill->overdue(),
        ];
    }

    /** @return array<string, mixed> */
    private function present(VendorBill $bill, bool $detail): array
    {
        return self::summary($bill) + [
            'revision' => $bill->revision,
            'vendor' => $bill->vendor ? ['id' => $bill->vendor->id, 'name' => $bill->vendor->name, 'type' => $bill->vendor->type] : null,
            'project' => $bill->project ? ['id' => $bill->project->id, 'name' => $bill->project->name] : null,
        ] + ($detail ? [
            'notes' => $bill->notes,
            'order' => $bill->order ? ['id' => $bill->order->id, 'number' => $bill->order->number(), 'title' => $bill->order->title, 'booked' => $bill->order->booked()] : null,
            'expense' => $bill->expense ? ['id' => $bill->expense->id, 'title' => $bill->expense->title] : null,
            'payments' => $bill->payments->map(fn (VendorBillPayment $payment) => [
                'id' => $payment->id, 'amount_cents' => $payment->amount_cents, 'paid_on' => $payment->paid_on->toDateString(),
                'method' => $payment->method, 'reference' => $payment->reference, 'recorded_by' => $payment->recorder?->name,
            ])->all(),
            'created_by' => $bill->creator?->name,
        ] : []);
    }
}
