<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\RecordActivity;
use App\Models\SalesDocument;
use App\Models\StoreOrder;
use App\Models\StoreProduct;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\OnlineStore;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The online store (legacy "Online Customer Shopping"). Staff with sales.manage keep the catalog; anyone can browse
 * it while the add-on is on; a signed-in customer with the invoices right orders, which publishes an invoice
 * on their account that they can pay online.
 */
class StoreController extends Controller
{
    private const MAX_LINES = 30;

    /** The catalog for visitors and customers. 404 while the add-on is off. */
    public function catalog(Request $request): JsonResponse
    {
        $settings = OnlineStore::settings();
        abort_unless($settings['enabled'], 404);
        // ?summary=1 only says the store is open, for the portal's menu.
        if ($request->boolean('summary')) {
            return response()->json(['data' => [], 'meta' => ['intro' => $settings['intro'], 'count' => StoreProduct::query()->where('active', true)->count()]]);
        }
        $products = StoreProduct::query()->with('options')->where('active', true)->orderBy('category')->orderBy('name')->get();

        return response()->json(['data' => $products->map(fn (StoreProduct $p): array => $p->present())->values(), 'meta' => ['intro' => $settings['intro']]]);
    }

    public function image(int $product): StreamedResponse
    {
        abort_unless(OnlineStore::enabled(), 404);
        $record = StoreProduct::query()->where('active', true)->findOrFail($product);
        $path = $record->imagePath();
        abort_if($path === null || ! Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, null, [
            'Content-Type' => Storage::disk('local')->mimeType($path) ?: 'application/octet-stream',
            'Cache-Control' => 'public, max-age=86400', 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    /** A customer orders: one published invoice on their account, due today. */
    public function order(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);
        abort_unless(OnlineStore::enabled(), 404);
        abort_unless($user->hasPortalPermission(PortalPermissions::INVOICES), 403, 'Your portal access does not include invoices. Ask us to turn it on to order online.');
        $input = $request->validate([
            'items' => ['required', 'list', 'min:1', 'max:'.self::MAX_LINES],
            'items.*' => ['required', 'array:product_id,option_id,quantity'],
            'items.*.product_id' => ['required', 'integer'],
            'items.*.option_id' => ['nullable', 'integer'],
            'items.*.quantity' => ['required', 'integer', 'between:1,99'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
        $products = StoreProduct::query()->with('options')->where('active', true)->whereIn('id', array_column($input['items'], 'product_id'))->get()->keyBy('id');
        $lines = [];
        foreach ($input['items'] as $index => $item) {
            $product = $products->get($item['product_id']);
            if ($product === null) {
                return response()->json(['message' => 'Something in your cart is no longer for sale. Reload the store and try again.', 'errors' => ["items.{$index}.product_id" => ['No longer for sale.']]], 422);
            }
            $option = null;
            if (isset($item['option_id'])) {
                $option = $product->options->firstWhere('id', (int) $item['option_id']);
                if ($option === null) {
                    return response()->json(['message' => 'A choice in your cart is no longer offered. Reload the store and try again.', 'errors' => ["items.{$index}.option_id" => ['No longer offered.']]], 422);
                }
            }
            $key = $product->id.':'.($option?->id ?? 0);
            if (isset($lines[$key])) {
                return response()->json(['message' => 'The same service and choice appear twice.', 'errors' => ["items.{$index}.product_id" => ['Listed twice.']]], 422);
            }
            $lines[$key] = ['product_id' => $product->id, 'option_id' => $option?->id, 'name' => $option === null ? $product->name : "{$product->name} ({$option->name()})",
                'quantity' => (int) $item['quantity'], 'unit_cents' => $option?->price_cents ?? $product->currentPrice()];
        }
        $lines = array_values($lines);
        $items = array_map(fn (array $line): array => ['description' => Str::limit($line['name'], 200, ''), 'quantity' => $line['quantity'], 'unit_cents' => $line['unit_cents']], $lines);
        $totals = SalesDocument::totals($items, 0, 0);
        $notes = trim((string) ($input['notes'] ?? ''));
        [$invoice, $order] = DB::transaction(function () use ($user, $items, $totals, $lines, $notes): array {
            $today = BusinessDay::today();
            $invoice = new SalesDocument;
            $invoice->forceFill([
                'customer_account_id' => $user->customer_account_id, 'created_by' => $user->id, 'kind' => 'invoice', 'status' => 'published', 'revision' => 1,
                'title' => 'Online order', 'notes' => $notes !== '' ? "Note from {$user->name}: {$notes}" : "Ordered online by {$user->name}.",
                'items' => $items, 'issue_date' => $today, 'due_date' => $today, 'published_at' => now(), 'tax_basis_points' => 0,
            ] + $totals)->save();
            $order = StoreOrder::query()->create([
                'sales_document_id' => $invoice->id, 'customer_account_id' => $user->customer_account_id, 'user_id' => $user->id,
                'items' => $lines, 'total_cents' => $invoice->total_cents,
            ]);
            RecordActivity::document($invoice, 'published', "{$user->name} ordered online", actorName: RecordActivity::CUSTOMER);

            return [$invoice, $order];
        }, 3);
        $account = $invoice->customerAccount()->value('name');
        CrmNotification::send($this->sellers(), null, 'store.order', 'New online order', trim($account.' · '.RecordActivity::money((int) $invoice->total_cents), ' ·'), "/admin/sales/{$invoice->id}");
        TelegramAlerts::invoice($invoice);

        return response()->json(['data' => ['order_id' => $order->id, 'invoice_id' => $invoice->id, 'total_cents' => $invoice->total_cents]], 201);
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $products = StoreProduct::query()->with('options')->orderBy('category')->orderBy('name')->get();
        $orders = StoreOrder::query()->with(['customerAccount:id,name', 'user:id,name', 'document:id,status,paid_cents,total_cents'])->latest()->limit(50)->get();

        return response()->json([
            'data' => $products->map(fn (StoreProduct $p): array => $p->present(true))->values(),
            'meta' => [
                'enabled' => OnlineStore::enabled(),
                'categories' => $products->pluck('category')->filter()->unique()->sort()->values(),
                'orders' => $orders->map(fn (StoreOrder $o): array => [
                    'id' => $o->id, 'invoice_id' => $o->sales_document_id, 'customer' => $o->customerAccount?->name, 'customer_id' => $o->customer_account_id,
                    'ordered_by' => $o->user?->name, 'items' => collect($o->items)->map(fn (array $line): string => "{$line['quantity']} × {$line['name']}")->values(),
                    'total_cents' => $o->total_cents, 'paid' => $o->document !== null && $o->document->paid_cents >= $o->document->total_cents,
                    'void' => $o->document?->status === 'void', 'ordered_at' => $o->created_at?->toISOString(),
                ]),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $product = new StoreProduct(['active' => true]);
        $product->created_by = $request->user()->id;

        return response()->json(['data' => $this->save($request, $product)->present(true)], 201);
    }

    /** POST, because an image upload can't travel in a PATCH form. */
    public function update(Request $request, int $product): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);

        return response()->json(['data' => $this->save($request, StoreProduct::query()->findOrFail($product))->present(true)]);
    }

    public function destroy(Request $request, int $product): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record = StoreProduct::query()->findOrFail($product);
        $path = $record->imagePath();
        $record->delete();
        if ($path !== null) {
            Storage::disk('local')->delete($path);
        }

        return response()->noContent();
    }

    /** Staff see pictures of hidden products too. */
    public function staffImage(int $product): StreamedResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $path = StoreProduct::query()->findOrFail($product)->imagePath();
        abort_if($path === null || ! Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, null, [
            'Content-Type' => Storage::disk('local')->mimeType($path) ?: 'application/octet-stream',
            'Cache-Control' => 'private, max-age=300', 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    private function save(Request $request, StoreProduct $product): StoreProduct
    {
        // A form upload can't carry a list of choices, so they may come as JSON text.
        if ($request->has('options_json')) {
            $decoded = json_decode((string) $request->input('options_json'), true);
            $request->merge(['options' => is_array($decoded) ? $decoded : 'invalid']);
        }
        $input = $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'category' => ['nullable', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:3000'],
            'unit' => ['nullable', 'string', 'max:40'],
            'price_cents' => ['required', 'integer', 'between:0,100000000'],
            'sale_price_cents' => ['nullable', 'integer', 'between:0,100000000', 'lt:price_cents'],
            'sale_ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:'.BusinessDay::date()],
            'active' => ['sometimes', 'boolean'],
            'image' => ['nullable', File::types(['jpg', 'jpeg', 'png', 'webp'])->max(5120)],
            'remove_image' => ['sometimes', 'boolean'],
            'options' => ['sometimes', 'nullable', 'list', 'max:80'],
            'options.*' => ['required', 'array:group,label,price_cents'],
            'options.*.group' => ['nullable', 'string', 'max:100'],
            'options.*.label' => ['required', 'string', 'max:150'],
            'options.*.price_cents' => ['required', 'integer', 'between:0,100000000'],
        ], ['sale_price_cents.lt' => 'The sale price must be lower than the regular price.']);
        $text = fn (string $key): ?string => trim((string) ($input[$key] ?? '')) ?: null;
        $product->fill([
            'name' => trim($input['name']), 'category' => $text('category'), 'description' => $text('description'), 'unit' => $text('unit'),
            'price_cents' => $input['price_cents'], 'sale_price_cents' => $input['sale_price_cents'] ?? null,
            'sale_ends_on' => isset($input['sale_price_cents']) ? ($input['sale_ends_on'] ?? null) : null,
            'active' => $request->boolean('active', $product->active ?? true),
        ]);
        $old = $product->imagePath();
        $upload = $request->file('image');
        if ($upload instanceof UploadedFile) {
            $product->image_blob = (string) Str::uuid();
            abort_unless(Storage::disk('local')->putFileAs('store-images', $upload, $product->image_blob), 503, 'The picture could not be saved.');
        } elseif ($request->boolean('remove_image')) {
            $product->image_blob = null;
        }
        DB::transaction(function () use ($product, $input, $request): void {
            $product->save();
            if ($request->has('options')) {
                // Choices are replaced as a whole; old orders keep their own copy of the names and prices.
                $product->options()->delete();
                foreach (array_values($input['options'] ?? []) as $sort => $option) {
                    $product->options()->create(['group_name' => trim((string) ($option['group'] ?? '')) ?: null, 'label' => trim($option['label']), 'price_cents' => $option['price_cents'], 'sort' => $sort]);
                }
            }
        });
        $product->load('options');
        if ($old !== null && $old !== $product->imagePath()) {
            Storage::disk('local')->delete($old);
        }

        return $product;
    }

    /** @return list<int> */
    private function sellers(): array
    {
        return User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::SALES_MANAGE)))
            ->pluck('id')->all();
    }
}
