<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CompanyProfile;
use App\Models\CrmNotification;
use App\Models\PurchaseOrder;
use App\Models\User;
use App\Notifications\PurchaseOrderMail;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

/** Emails a purchase order to its vendor, and the vendor's signed-out page to read it and confirm receipt. */
class PurchaseOrderLinkController extends Controller
{
    /** A draft becomes ordered when it is emailed. The private link is made once and kept until the order is cancelled. */
    public function email(Request $request, int $order): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'to' => ['required', 'email:filter', 'max:254'],
            'message' => ['nullable', 'string', 'max:2000'],
        ]);
        $record = DB::transaction(function () use ($order, $input): PurchaseOrder {
            $record = PurchaseOrder::query()->with('vendor')->lockForUpdate()->findOrFail($order);
            abort_unless($record->revision === (int) $input['revision'], 409, 'This order has changed. Refresh before trying again.');
            abort_unless(in_array($record->status, ['draft', 'sent'], true), 409, 'Only a draft or ordered purchase order can be emailed.');
            $record->forceFill([
                'status' => 'sent',
                'ordered_on' => $record->ordered_on ?? BusinessDay::date(),
                'public_hash' => $record->public_hash ?? Str::random(40),
                'vendor_message' => filled($input['message'] ?? null) ? trim($input['message']) : null,
                'sent_to' => mb_strtolower($input['to']),
                'last_emailed_at' => now(),
                'revision' => $record->revision + 1,
            ])->save();

            return $record;
        }, 3);
        Notification::route('mail', [$record->sent_to => $record->vendor?->name ?? $record->sent_to])
            ->notify((new PurchaseOrderMail($record))->locale(User::languageOfEmail($record->sent_to)));

        return response()->json(['data' => ['revision' => $record->revision, 'vendor_link' => $record->publicPath(), 'last_emailed_at' => $record->last_emailed_at?->toIso8601String()]]);
    }

    public function publicShow(int $order, string $hash): JsonResponse
    {
        return response()->json(['data' => $this->publicView($this->publicRecord($order, $hash))]);
    }

    /** The vendor confirms, once, that they received the order. Whoever wrote it hears about it in the bell. */
    public function publicConfirm(Request $request, int $order, string $hash): JsonResponse
    {
        $record = $this->publicRecord($order, $hash);
        $input = $request->validate(['name' => ['required', 'string', 'max:120']]);
        $updated = DB::transaction(function () use ($record, $input): PurchaseOrder {
            $locked = PurchaseOrder::query()->lockForUpdate()->findOrFail($record->id);
            abort_if($locked->receipt_confirmed_at !== null, 409, 'This order was already confirmed.');
            $locked->forceFill(['receipt_confirmed_at' => now(), 'receipt_confirmed_by' => trim($input['name'])])->save();

            return $locked;
        }, 3);
        $vendor = $updated->vendor?->name ?? 'The vendor';
        CrmNotification::send([$updated->created_by], null, 'purchase_order', "{$vendor} confirmed purchase order {$updated->number()}", $updated->title, "/admin/purchase-orders/{$updated->id}");

        return response()->json(['data' => $this->publicView($updated)]);
    }

    private function publicRecord(int $order, string $hash): PurchaseOrder
    {
        $record = PurchaseOrder::query()->whereNotNull('public_hash')->whereIn('status', ['sent', 'received'])->find($order);
        abort_unless($record !== null && hash_equals((string) $record->public_hash, $hash), 404);

        return $record;
    }

    /** What the vendor sees: the order itself, never staff names, internal notes or other records. @return array<string, mixed> */
    private function publicView(PurchaseOrder $order): array
    {
        $order->loadMissing(['vendor:id,name', 'project:id,name']);
        $company = CompanyProfile::current();

        return [
            'id' => $order->id, 'number' => $order->number(), 'title' => $order->title, 'status' => $order->status,
            'items' => $order->items, 'total_cents' => $order->total_cents,
            'ordered_on' => $order->ordered_on?->toDateString(), 'expected_on' => $order->expected_on?->toDateString(),
            'company' => $company->name ?: config('app.name'), 'vendor' => $order->vendor?->name, 'project' => $order->project?->name,
            'message' => $order->vendor_message,
            'receipt_confirmed_at' => $order->receipt_confirmed_at?->toIso8601String(), 'receipt_confirmed_by' => $order->receipt_confirmed_by,
        ];
    }
}
