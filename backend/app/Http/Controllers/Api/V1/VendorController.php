<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ProjectVendor;
use App\Models\Vendor;
use App\Models\VendorBill;
use App\Models\VendorFile;
use App\Models\VendorQuote;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/** Subcontractors and suppliers (purchasing.manage). */
class VendorController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $input = $request->validate([
            'type' => ['nullable', Rule::in(Vendor::TYPES)],
            'q' => ['nullable', 'string', 'max:100'],
            'active' => ['nullable', 'boolean'],
            'application' => ['nullable', Rule::in(Vendor::APPLICATION_STATUSES)],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = Vendor::query()->withCount(['purchaseOrders as open_orders' => fn (Builder $orders) => $orders->whereIn('status', ['draft', 'sent'])]);
        if (isset($input['type'])) {
            $query->where('type', $input['type']);
        }
        if (isset($input['active'])) {
            $query->where('active', (bool) $input['active']);
        }
        if (isset($input['application'])) {
            $query->where('application_status', $input['application']);
        }
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $query->where(fn (Builder $inner) => $inner->where('name', 'like', $term)->orWhere('contact_name', 'like', $term)->orWhere('trade', 'like', $term)->orWhere('email', 'like', $term));
        }
        $page = $query->orderByDesc('active')->orderBy('name')->paginate(25)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (Vendor $vendor) => $this->present($vendor))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'pending_applications' => Vendor::query()->where('application_status', 'pending')->count()],
        ]);
    }

    public function show(int $vendor): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $record = Vendor::query()->findOrFail($vendor);
        $orders = $record->purchaseOrders()->with('project:id,name')->latest('id')->limit(50)->get();

        return response()->json(['data' => $this->present($record) + [
            'orders' => $orders->map(fn ($order) => [
                'id' => $order->id, 'number' => $order->number(), 'title' => $order->title, 'status' => $order->status,
                'total_cents' => $order->total_cents, 'ordered_on' => $order->ordered_on?->toDateString(),
                'project' => $order->project ? ['id' => $order->project->id, 'name' => $order->project->name] : null,
            ])->all(),
            'files' => $record->files->map(fn (VendorFile $file) => ['id' => $file->id, 'name' => $file->name, 'size' => $file->size, 'uploaded_at' => $file->created_at?->toIso8601String()])->all(),
            'spent_cents' => (int) $record->purchaseOrders()->where('status', 'received')->sum('total_cents'),
            'projects' => ProjectVendor::query()->where('vendor_id', $record->id)->whereHas('project')->with('project:id,name,status')->latest('id')->limit(50)->get()
                ->map(fn (ProjectVendor $link) => ['id' => $link->project->id, 'name' => $link->project->name, 'status' => $link->project->status, 'trade' => $link->trade, 'scope' => $link->scope])->all(),
            'bills' => VendorBill::query()->where('vendor_id', $record->id)->latest('billed_on')->latest('id')->limit(50)->get()
                ->map(fn (VendorBill $bill) => VendorBillController::summary($bill))->all(),
            'owed_cents' => (int) VendorBill::query()->where('vendor_id', $record->id)->whereNull('voided_at')->whereColumn('paid_cents', '<', 'amount_cents')->sum(DB::raw('amount_cents - paid_cents')),
            'quotes' => VendorQuote::query()->where('vendor_id', $record->id)->latest('id')->limit(50)->get(['id', 'number', 'title', 'status', 'amount_cents', 'quoted_on'])
                ->map(fn (VendorQuote $quote) => ['id' => $quote->id, 'number' => $quote->number, 'title' => $quote->title, 'status' => $quote->status, 'amount_cents' => $quote->amount_cents, 'quoted_on' => $quote->quoted_on?->toDateString()])->all(),
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $vendor = new Vendor;
        $vendor->forceFill($this->values($request, true) + ['created_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($vendor)], 201);
    }

    public function update(Request $request, int $vendor): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $record = Vendor::query()->findOrFail($vendor);
        $record->forceFill($this->values($request, false))->save();

        return response()->json(['data' => $this->present($record)]);
    }

    public function destroy(Request $request, int $vendor): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to move this vendor to Trash.']);
        }
        $record = Vendor::query()->findOrFail($vendor);
        abort_if($record->purchaseOrders()->whereIn('status', ['draft', 'sent'])->exists(), 409, 'Receive or cancel this vendor\'s open orders first.');
        abort_if(VendorBill::query()->where('vendor_id', $record->id)->whereNull('voided_at')->whereColumn('paid_cents', '<', 'amount_cents')->exists(), 409, 'Pay or void this vendor\'s open bills first.');
        $record->moveToTrash($request->user());

        return response()->noContent();
    }

    public function upload(Request $request, int $vendor): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $record = Vendor::query()->findOrFail($vendor);
        $upload = $request->validate(['file' => ['required', File::types(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'txt', 'doc', 'docx'])->max(5120)]])['file'];
        $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $upload->getClientOriginalName()) ?? ''), 180, '');
        $file = new VendorFile([
            'vendor_id' => $record->id,
            'name' => $name !== '' && $name !== '.' && $name !== '..' ? $name : 'Document',
            'blob_id' => (string) Str::uuid(),
            'size' => $upload->getSize(),
            'uploaded_by' => $request->user()->id,
        ]);
        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('vendor-files', $upload, $file->blob_id), 503, 'The file could not be saved.');
        try {
            $file->save();
        } catch (Throwable $error) {
            $disk->delete($file->storagePath());

            throw $error;
        }

        return response()->json(['data' => ['id' => $file->id, 'name' => $file->name, 'size' => $file->size]], 201);
    }

    public function download(int $vendor, int $file): StreamedResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $record = VendorFile::query()->where('vendor_id', Vendor::query()->findOrFail($vendor)->id)->findOrFail($file);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($record->storagePath()), 404);

        return $disk->download($record->storagePath(), $record->name, [
            'Content-Type' => 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** Files are removed for good, so this asks for the typed confirmation. */
    public function destroyFile(Request $request, int $vendor, int $file): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this file.']);
        }
        $record = VendorFile::query()->where('vendor_id', $vendor)->findOrFail($file);
        $record->delete();
        Storage::disk('local')->delete($record->storagePath());

        return response()->noContent();
    }

    private function values(Request $request, bool $creating): array
    {
        $input = $request->validate([
            'type' => [$creating ? 'required' : 'sometimes', Rule::in(Vendor::TYPES)],
            'name' => ['required', 'string', 'max:160'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:50'],
            'trade' => ['nullable', 'string', 'max:80'],
            'website' => ['nullable', 'url:http,https', 'max:255'],
            'license_number' => ['nullable', 'string', 'max:80'],
            'insurance_expires_on' => ['nullable', 'date_format:Y-m-d'],
            'address' => ['nullable', 'string', 'max:500'],
            'notes' => ['nullable', 'string', 'max:3000'],
            'active' => ['sometimes', 'boolean'],
        ]);

        return collect($input)->map(fn ($value) => is_string($value) ? (trim($value) === '' ? null : trim($value)) : $value)->all();
    }

    /** @return array<string, mixed> */
    private function present(Vendor $vendor): array
    {
        return [
            'id' => $vendor->id, 'type' => $vendor->type, 'name' => $vendor->name, 'contact_name' => $vendor->contact_name,
            'email' => $vendor->email, 'phone' => $vendor->phone, 'website' => $vendor->website, 'trade' => $vendor->trade, 'license_number' => $vendor->license_number,
            'insurance_expires_on' => $vendor->insurance_expires_on?->toDateString(), 'insurance_warning' => $vendor->insuranceWarning(),
            'address' => $vendor->address, 'notes' => $vendor->notes, 'active' => $vendor->active,
            'open_orders' => $vendor->open_orders ?? null,
            'application_status' => $vendor->application_status, 'applied_at' => $vendor->applied_at?->toIso8601String(),
            'reviewed_at' => $vendor->reviewed_at?->toIso8601String(),
            'portal_link' => $vendor->portalPath(), 'portal_emailed_at' => $vendor->portal_emailed_at?->toIso8601String(),
        ];
    }
}
