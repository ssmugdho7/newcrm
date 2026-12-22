<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CompanyProfile;
use App\Models\CrmNotification;
use App\Models\PurchaseOrder;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorBill;
use App\Models\VendorContract;
use App\Models\VendorFile;
use App\Notifications\VendorPortalMail;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Throwable;

/** A vendor's private portal link: staff turn it on, off or email it; the vendor reads their records and sends documents. */
class VendorPortalController extends Controller
{
    /** enable makes a link (kept while on), disable ends it, email sends it to the vendor's address. */
    public function update(Request $request, int $vendor): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $action = $request->validate(['action' => ['required', Rule::in(['enable', 'disable', 'email'])]])['action'];
        $record = DB::transaction(function () use ($vendor, $action): Vendor {
            $record = Vendor::query()->lockForUpdate()->findOrFail($vendor);
            if ($action === 'disable') {
                $record->forceFill(['portal_hash' => null, 'portal_emailed_at' => null])->save();

                return $record;
            }
            abort_unless($record->active, 409, 'Turn the vendor back on before sharing their portal.');
            if ($action === 'email') {
                abort_if(blank($record->email), 422, 'Add an email address for this vendor first.');
            }
            $record->forceFill(['portal_hash' => $record->portal_hash ?? Str::random(40)] + ($action === 'email' ? ['portal_emailed_at' => now()] : []))->save();

            return $record;
        }, 3);
        if ($action === 'email') {
            Notification::route('mail', [$record->email => $record->name])
                ->notify((new VendorPortalMail($record))->locale(User::languageOfEmail($record->email)));
        }

        return response()->json(['data' => ['portal_link' => $record->portalPath(), 'portal_emailed_at' => $record->portal_emailed_at?->toIso8601String()]]);
    }

    public function publicShow(int $vendor, string $hash): JsonResponse
    {
        $record = $this->publicRecord($vendor, $hash);

        return response()->json(['data' => $this->publicView($record)]);
    }

    /** The vendor sends a document; an insurance expiry date they give updates their record. */
    public function publicUpload(Request $request, int $vendor, string $hash): JsonResponse
    {
        $record = $this->publicRecord($vendor, $hash);
        $input = $request->validate([
            'file' => ['required', File::types(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx'])->max(5120)],
            'kind' => ['required', Rule::in(['insurance', 'w9', 'license', 'other'])],
            'insurance_expires_on' => ['nullable', 'date_format:Y-m-d', 'after:today'],
        ]);
        $labels = ['insurance' => 'Certificate of insurance', 'w9' => 'W-9', 'license' => 'Licence', 'other' => 'Document'];
        $upload = $input['file'];
        $original = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $upload->getClientOriginalName()) ?? ''), 120, '');
        $file = new VendorFile([
            'vendor_id' => $record->id,
            'name' => Str::limit('Portal · '.$labels[$input['kind']].($original !== '' && $original !== '.' && $original !== '..' ? ' · '.$original : ''), 180, ''),
            'blob_id' => (string) Str::uuid(),
            'size' => $upload->getSize(),
            'uploaded_by' => null,
        ]);
        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('vendor-files', $upload, $file->blob_id), 503, 'The file could not be saved.');
        try {
            $file->save();
        } catch (Throwable $error) {
            $disk->delete($file->storagePath());

            throw $error;
        }
        if ($input['kind'] === 'insurance' && isset($input['insurance_expires_on'])) {
            $record->forceFill(['insurance_expires_on' => $input['insurance_expires_on']])->save();
        }
        CrmNotification::send($this->purchasingStaff(), null, 'vendor.document', "{$record->name} sent a document", $labels[$input['kind']], "/admin/vendors/{$record->id}");

        return response()->json(['data' => $this->publicView($record->refresh())], 201);
    }

    private function publicRecord(int $vendor, string $hash): Vendor
    {
        $record = Vendor::query()->whereNotNull('portal_hash')->where('active', true)->find($vendor);
        abort_unless($record !== null && hash_equals((string) $record->portal_hash, $hash), 404);

        return $record;
    }

    /** Only this vendor's own live records, and never internal notes, staff names or other vendors. @return array<string, mixed> */
    private function publicView(Vendor $vendor): array
    {
        $company = CompanyProfile::current();
        $orders = PurchaseOrder::query()->where('vendor_id', $vendor->id)->whereIn('status', ['sent', 'received'])->with('project:id,name')->latest('id')->limit(50)->get();
        $contracts = VendorContract::query()->where('vendor_id', $vendor->id)->whereIn('status', ['sent', 'signed'])->latest('id')->limit(50)->get();
        $bills = VendorBill::query()->where('vendor_id', $vendor->id)->whereNull('voided_at')->latest('billed_on')->latest('id')->limit(50)->get();

        return [
            'id' => $vendor->id, 'name' => $vendor->name, 'company' => $company->name ?: config('app.name'),
            'insurance_expires_on' => $vendor->insurance_expires_on?->toDateString(), 'insurance_warning' => $vendor->insuranceWarning(),
            'orders' => $orders->map(fn (PurchaseOrder $order) => [
                'number' => $order->number(), 'title' => $order->title, 'status' => $order->status, 'total_cents' => $order->total_cents,
                'ordered_on' => $order->ordered_on?->toDateString(), 'expected_on' => $order->expected_on?->toDateString(),
                'project' => $order->project?->name, 'confirmed' => $order->receipt_confirmed_at !== null, 'link' => $order->publicPath(),
            ])->all(),
            'contracts' => $contracts->map(fn (VendorContract $contract) => [
                'number' => $contract->number(), 'title' => $contract->title, 'status' => $contract->status, 'value_cents' => $contract->value_cents,
                'link' => $contract->public_hash !== null ? $contract->publicPath() : null,
            ])->all(),
            'bills' => $bills->map(fn (VendorBill $bill) => [
                'number' => $bill->number, 'title' => $bill->title, 'state' => $bill->state(), 'amount_cents' => $bill->amount_cents,
                'paid_cents' => $bill->paid_cents, 'balance_cents' => $bill->balanceCents(), 'billed_on' => $bill->billed_on->toDateString(), 'due_on' => $bill->due_on?->toDateString(),
            ])->all(),
            'documents' => $vendor->files()->latest('id')->limit(50)->get(['id', 'name', 'created_at'])
                ->map(fn (VendorFile $file) => ['name' => $file->name, 'added_on' => $file->created_at?->toDateString()])->all(),
        ];
    }

    /** @return list<int> */
    private function purchasingStaff(): array
    {
        return User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::PURCHASING_MANAGE)))
            ->pluck('id')->all();
    }
}
