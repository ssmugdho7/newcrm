<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Project;
use App\Models\PurchaseOrder;
use App\Models\PurchasingItem;
use App\Models\Vendor;
use App\Models\VendorBill;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Purchase orders to subcontractors and suppliers (purchasing.manage). */
class PurchaseOrderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $input = $request->validate([
            'status' => ['nullable', Rule::in(PurchaseOrder::STATUSES)],
            'vendor' => ['nullable', 'integer'],
            'project' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = PurchaseOrder::query()->with(['vendor:id,name,type', 'project:id,name']);
        foreach (['status' => 'status', 'vendor' => 'vendor_id', 'project' => 'project_id'] as $param => $column) {
            if (isset($input[$param])) {
                $query->where($column, $input[$param]);
            }
        }
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $id = preg_match('/^(?:PO)?-?0*(\d{1,15})$/i', trim($input['q']), $match) ? (int) $match[1] : null;
            $query->where(fn (Builder $inner) => $inner->where('title', 'like', $term)->orWhere('number', trim($input['q']))
                ->orWhereHas('vendor', fn (Builder $vendor) => $vendor->where('name', 'like', $term))
                ->when($id !== null, fn (Builder $byId) => $byId->orWhere('id', $id)));
        }
        $page = $query->latest('id')->paginate(20)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (PurchaseOrder $order) => $this->present($order, false))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /** Choices for the order form: active vendors and open projects. */
    public function options(): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);

        return response()->json(['data' => [
            'vendors' => Vendor::query()->where('active', true)->orderBy('name')->limit(1000)->get(['id', 'name', 'type']),
            'projects' => Project::query()->where('status', '!=', 'completed')->orderBy('name')->limit(1000)->get(['id', 'name']),
            'items' => PurchasingItem::query()->where('active', true)->orderBy('name')->limit(1000)->get(['id', 'code', 'name', 'unit', 'cost_cents', 'vendor_id']),
        ]]);
    }

    public function show(int $order): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);

        return response()->json(['data' => $this->present($this->load($order), true)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $order = new PurchaseOrder;
        $order->forceFill($this->values($request) + ['status' => 'draft', 'revision' => 1, 'created_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($this->load($order->id), true)], 201);
    }

    public function update(Request $request, int $order): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        $values = $this->values($request);
        DB::transaction(function () use ($order, $revision, $values): void {
            $record = $this->lock($order, $revision);
            abort_unless($record->status === 'draft', 409, 'Only a draft order can be edited.');
            $record->forceFill($values + ['revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($order), true)]);
    }

    /** send (draft→sent), receive (sent→received), cancel (draft or sent→cancelled). */
    public function transition(Request $request, int $order): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'action' => ['required', Rule::in(['send', 'receive', 'cancel'])],
            'received_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
        ]);
        DB::transaction(function () use ($order, $input): void {
            $record = $this->lock($order, (int) $input['revision']);
            $from = ['send' => ['draft'], 'receive' => ['sent'], 'cancel' => ['draft', 'sent']][$input['action']];
            abort_unless(in_array($record->status, $from, true), 409, 'This order cannot make that change.');
            $record->forceFill(match ($input['action']) {
                'send' => ['status' => 'sent', 'ordered_on' => $record->ordered_on ?? now()->toDateString()],
                'receive' => ['status' => 'received', 'received_on' => $input['received_on'] ?? now()->toDateString()],
                'cancel' => ['status' => 'cancelled', 'public_hash' => null],
            } + ['revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($order), true)]);
    }

    /** Books a received order as one expense (subcontractor or materials), once. */
    public function recordExpense(Request $request, int $order): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'billable' => ['sometimes', 'boolean']]);
        DB::transaction(function () use ($request, $order, $input): void {
            $record = $this->lock($order, (int) $input['revision']);
            abort_unless($record->status === 'received', 409, 'Receive the order before recording it as an expense.');
            abort_if($record->expense_id !== null, 409, 'This order is already recorded as an expense.');
            abort_if(VendorBill::query()->where('purchase_order_id', $record->id)->whereNotNull('expense_id')->exists(), 409, 'A bill for this order is already recorded as an expense.');
            $vendor = $record->vendor;
            $expense = new Expense;
            $expense->forceFill([
                'category' => $vendor?->type === 'subcontractor' ? 'subcontractor' : 'materials',
                'title' => mb_substr($record->number().' · '.$record->title, 0, 160),
                'vendor' => $vendor ? mb_substr($vendor->name, 0, 120) : null,
                'vendor_id' => $vendor?->id,
                'amount_cents' => $record->total_cents,
                'spent_on' => ($record->received_on ?? now())->toDateString(),
                'billable' => (bool) ($input['billable'] ?? false),
                'project_id' => $record->project_id,
                'customer_account_id' => $record->project?->customer_account_id,
                'recorded_by' => $request->user()->id,
            ])->save();
            $record->forceFill(['expense_id' => $expense->id, 'revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($order), true)]);
    }

    public function destroy(Request $request, int $order): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to move this order to Trash.']);
        }
        DB::transaction(function () use ($request, $order, $revision): void {
            $record = $this->lock($order, $revision);
            abort_unless(in_array($record->status, ['draft', 'cancelled'], true), 409, 'Only draft or cancelled orders can be deleted.');
            $record->forceFill(['revision' => $record->revision + 1]);
            $record->moveToTrash($request->user());
        }, 3);

        return response()->noContent();
    }

    private function load(int $id): PurchaseOrder
    {
        return PurchaseOrder::query()->with(['vendor', 'project:id,name,customer_account_id', 'expense:id,title', 'creator:id,name'])->findOrFail($id);
    }

    private function lock(int $id, int $revision): PurchaseOrder
    {
        $record = PurchaseOrder::query()->with(['vendor', 'project:id,customer_account_id'])->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This order has changed. Refresh before trying again.');

        return $record;
    }

    private function values(Request $request): array
    {
        $input = $request->validate([
            'vendor_id' => ['required', 'integer', Rule::exists('vendors', 'id')->whereNull('deleted_at')],
            'project_id' => ['nullable', 'integer', Rule::exists('projects', 'id')->whereNull('deleted_at')],
            'title' => ['required', 'string', 'max:180'],
            'notes' => ['nullable', 'string', 'max:3000'],
            'ordered_on' => ['nullable', 'date_format:Y-m-d'],
            'expected_on' => ['nullable', 'date_format:Y-m-d'],
            'items' => ['required', 'list', 'min:1', 'max:60'],
            'items.*' => ['required', 'array:description,quantity,unit_cents'],
            'items.*.description' => ['required', 'string', 'max:200'],
            'items.*.quantity' => ['required', 'integer', 'between:1,100000'],
            'items.*.unit_cents' => ['required', 'integer', 'between:0,1000000000'],
        ]);
        $items = array_map(fn (array $item): array => ['description' => $item['description'], 'quantity' => (int) $item['quantity'], 'unit_cents' => (int) $item['unit_cents']], $input['items']);
        $total = array_sum(array_map(fn (array $item): int => $item['quantity'] * $item['unit_cents'], $items));
        if ($total > 100_000_000_000) {
            throw ValidationException::withMessages(['items' => 'The total exceeds the order limit.']);
        }
        if (! Vendor::query()->whereKey($input['vendor_id'])->where('active', true)->exists()) {
            throw ValidationException::withMessages(['vendor_id' => 'Choose an active vendor.']);
        }

        return [
            'vendor_id' => $input['vendor_id'], 'project_id' => $input['project_id'] ?? null, 'title' => $input['title'],
            'notes' => $input['notes'] ?? null, 'ordered_on' => $input['ordered_on'] ?? null, 'expected_on' => $input['expected_on'] ?? null,
            'items' => $items, 'total_cents' => $total,
        ];
    }

    /** @return array<string, mixed> */
    private function present(PurchaseOrder $order, bool $detail): array
    {
        return [
            'id' => $order->id, 'number' => $order->number(), 'title' => $order->title, 'status' => $order->status,
            'total_cents' => $order->total_cents, 'revision' => $order->revision,
            'ordered_on' => $order->ordered_on?->toDateString(), 'expected_on' => $order->expected_on?->toDateString(), 'received_on' => $order->received_on?->toDateString(),
            'late' => $order->status === 'sent' && $order->expected_on !== null && $order->expected_on->isPast() && ! $order->expected_on->isToday(),
            'vendor' => $order->vendor ? ['id' => $order->vendor->id, 'name' => $order->vendor->name, 'type' => $order->vendor->type] : null,
            'project' => $order->project ? ['id' => $order->project->id, 'name' => $order->project->name] : null,
        ] + ($detail ? [
            'items' => $order->items, 'notes' => $order->notes,
            'expense' => $order->expense ? ['id' => $order->expense->id, 'title' => $order->expense->title] : null,
            'created_by' => $order->creator?->name,
            'vendor_message' => $order->vendor_message,
            'vendor_email' => $order->vendor?->email,
            'sent_to' => $order->sent_to,
            'last_emailed_at' => $order->last_emailed_at?->toIso8601String(),
            'receipt_confirmed_at' => $order->receipt_confirmed_at?->toIso8601String(),
            'receipt_confirmed_by' => $order->receipt_confirmed_by,
            'vendor_link' => $order->publicPath(),
        ] : []);
    }
}
