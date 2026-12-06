<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\PurchaseOrder;
use App\Models\Vendor;
use App\Models\VendorQuote;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Prices that vendors quoted, so staff can compare, accept and turn one into an order. */
class VendorQuoteController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $input = $request->validate([
            'status' => ['nullable', Rule::in(VendorQuote::STATUSES)],
            'vendor' => ['nullable', 'integer'],
            'project' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = VendorQuote::query()->with(['vendor:id,name,type', 'project:id,name']);
        foreach (['status' => 'status', 'vendor' => 'vendor_id', 'project' => 'project_id'] as $param => $column) {
            if (isset($input[$param])) {
                $query->where($column, $input[$param]);
            }
        }
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $query->where(fn (Builder $inner) => $inner->where('title', 'like', $term)->orWhere('number', 'like', $term)
                ->orWhereHas('vendor', fn (Builder $vendor) => $vendor->where('name', 'like', $term)));
        }
        $page = $query->latest('id')->paginate(20)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (VendorQuote $quote) => $this->present($quote, false))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function show(int $quote): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);

        return response()->json(['data' => $this->present($this->load($quote), true)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $quote = new VendorQuote;
        $quote->forceFill($this->values($request) + ['status' => 'received', 'revision' => 1, 'created_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($this->load($quote->id), true)], 201);
    }

    public function update(Request $request, int $quote): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        $values = $this->values($request);
        DB::transaction(function () use ($quote, $revision, $values): void {
            $record = $this->lock($quote, $revision);
            abort_unless($record->status === 'received', 409, 'Reopen the quote before editing it.');
            $record->forceFill($values + ['revision' => $record->revision + 1])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($quote), true)]);
    }

    /** accept or decline a received quote; reopen an accepted or declined one that has no order yet. */
    public function transition(Request $request, int $quote): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'action' => ['required', Rule::in(['accept', 'decline', 'reopen'])]]);
        DB::transaction(function () use ($quote, $input): void {
            $record = $this->lock($quote, (int) $input['revision']);
            $from = ['accept' => ['received'], 'decline' => ['received'], 'reopen' => ['accepted', 'declined']][$input['action']];
            abort_unless(in_array($record->status, $from, true), 409, 'This quote cannot make that change.');
            abort_if($input['action'] === 'reopen' && $record->purchase_order_id !== null, 409, 'This quote already became an order.');
            $record->forceFill([
                'status' => ['accept' => 'accepted', 'decline' => 'declined', 'reopen' => 'received'][$input['action']],
                'revision' => $record->revision + 1,
            ])->save();
        }, 3);

        return response()->json(['data' => $this->present($this->load($quote), true)]);
    }

    /** Turns an accepted quote into one draft purchase order, once. */
    public function makeOrder(Request $request, int $quote): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        $orderId = DB::transaction(function () use ($request, $quote, $revision): int {
            $record = $this->lock($quote, $revision);
            abort_unless($record->status === 'accepted', 409, 'Accept the quote before ordering.');
            abort_if($record->purchase_order_id !== null, 409, 'This quote already became an order.');
            abort_unless(Vendor::query()->whereKey($record->vendor_id)->where('active', true)->exists(), 409, 'This vendor is inactive.');
            $order = new PurchaseOrder;
            $order->forceFill([
                'vendor_id' => $record->vendor_id, 'project_id' => $record->project_id, 'title' => $record->title, 'status' => 'draft',
                'items' => [['description' => mb_substr($record->title, 0, 200), 'quantity' => 1, 'unit_cents' => $record->amount_cents]],
                'total_cents' => $record->amount_cents,
                'notes' => trim('From vendor quote'.($record->number ? ' '.$record->number : ' #'.$record->id).".\n".($record->notes ?? '')),
                'revision' => 1, 'created_by' => $request->user()->id,
            ])->save();
            $record->forceFill(['purchase_order_id' => $order->id, 'revision' => $record->revision + 1])->save();

            return $order->id;
        }, 3);

        return response()->json(['data' => $this->present($this->load($quote), true) + ['created_order_id' => $orderId]], 201);
    }

    public function destroy(Request $request, int $quote): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $revision = (int) $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this quote.']);
        }
        DB::transaction(function () use ($request, $quote, $revision): void {
            $record = $this->lock($quote, $revision);
            $record->forceFill(['revision' => $record->revision + 1]);
            $record->moveToTrash($request->user());
        }, 3);

        return response()->noContent();
    }

    private function load(int $id): VendorQuote
    {
        return VendorQuote::query()->with(['vendor', 'project:id,name', 'order:id,number,title,status', 'creator:id,name'])->findOrFail($id);
    }

    private function lock(int $id, int $revision): VendorQuote
    {
        $record = VendorQuote::query()->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This quote has changed. Refresh before trying again.');

        return $record;
    }

    private function values(Request $request): array
    {
        $input = $request->validate([
            'vendor_id' => ['required', 'integer', Rule::exists('vendors', 'id')->whereNull('deleted_at')],
            'project_id' => ['nullable', 'integer', Rule::exists('projects', 'id')->whereNull('deleted_at')],
            'number' => ['nullable', 'string', 'max:60'],
            'title' => ['required', 'string', 'max:180'],
            'amount_cents' => ['required', 'integer', 'min:0', 'max:100000000000'],
            'quoted_on' => ['nullable', 'date_format:Y-m-d'],
            'valid_until' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:3000'],
        ]);

        return [
            'vendor_id' => (int) $input['vendor_id'], 'project_id' => $input['project_id'] ?? null,
            'number' => filled($input['number'] ?? null) ? trim($input['number']) : null, 'title' => $input['title'],
            'amount_cents' => (int) $input['amount_cents'], 'quoted_on' => $input['quoted_on'] ?? null,
            'valid_until' => $input['valid_until'] ?? null, 'notes' => $input['notes'] ?? null,
        ];
    }

    /** @return array<string, mixed> */
    private function present(VendorQuote $quote, bool $detail): array
    {
        return [
            'id' => $quote->id, 'number' => $quote->number, 'title' => $quote->title, 'status' => $quote->status,
            'amount_cents' => $quote->amount_cents, 'revision' => $quote->revision, 'expired' => $quote->expired(),
            'quoted_on' => $quote->quoted_on?->toDateString(), 'valid_until' => $quote->valid_until?->toDateString(),
            'vendor' => $quote->vendor ? ['id' => $quote->vendor->id, 'name' => $quote->vendor->name, 'type' => $quote->vendor->type, 'active' => (bool) $quote->vendor->active] : null,
            'project' => $quote->project ? ['id' => $quote->project->id, 'name' => $quote->project->name] : null,
        ] + ($detail ? [
            'notes' => $quote->notes,
            'order' => $quote->order ? ['id' => $quote->order->id, 'number' => $quote->order->number(), 'title' => $quote->order->title, 'status' => $quote->order->status] : null,
            'created_by' => $quote->creator?->name,
        ] : []);
    }
}
