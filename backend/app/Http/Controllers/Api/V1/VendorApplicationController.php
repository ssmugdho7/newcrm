<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CompanyProfile;
use App\Models\CrmNotification;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorFile;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Throwable;

/** Subcontractors apply through a public form; purchasing staff approve or reject them. */
class VendorApplicationController extends Controller
{
    public function publicShow(): JsonResponse
    {
        return response()->json(['data' => ['company' => CompanyProfile::current()->name ?: config('app.name')]]);
    }

    /** Creates an inactive subcontractor waiting for review. A second application from the same email adds a note instead. */
    public function publicSubmit(Request $request): JsonResponse
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'contact_name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email:filter', 'max:254'],
            'phone' => ['required', 'string', 'max:50'],
            'trade' => ['required', 'string', 'max:80'],
            'website' => ['nullable', 'url:http,https', 'max:255'],
            'license_number' => ['nullable', 'string', 'max:80'],
            'insurance_expires_on' => ['nullable', 'date_format:Y-m-d'],
            'address' => ['nullable', 'string', 'max:500'],
            'about' => ['nullable', 'string', 'max:3000'],
            'certificate' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png', 'webp'])->max(5120)],
            'company_fax' => ['nullable', 'string', 'max:255'],
        ]);
        $done = response()->json(['data' => ['message' => 'Thanks for applying. The team will review your details and contact you.']], 201);
        // Honeypot: people never see this field, so a value means a bot. Answer as if it worked.
        if (filled($input['company_fax'] ?? null)) {
            return $done;
        }
        $clean = fn (?string $value): ?string => filled($value) ? trim($value) : null;
        $email = mb_strtolower(trim($input['email']));
        $existing = Vendor::query()->where('application_status', 'pending')->where('email', $email)->first();
        if ($existing !== null) {
            $existing->forceFill(['notes' => Str::limit(trim(($existing->notes ?? '')."\n\nApplied again on ".BusinessDay::date().'.'), 3000, '')])->save();
            $this->storeCertificate($request, $existing);

            return $done;
        }
        $vendor = DB::transaction(function () use ($input, $clean, $email): Vendor {
            $vendor = new Vendor;
            $vendor->forceFill([
                'type' => 'subcontractor', 'name' => trim($input['name']), 'contact_name' => trim($input['contact_name']), 'email' => $email,
                'phone' => trim($input['phone']), 'trade' => trim($input['trade']), 'website' => $clean($input['website'] ?? null),
                'license_number' => $clean($input['license_number'] ?? null), 'insurance_expires_on' => $input['insurance_expires_on'] ?? null,
                'address' => $clean($input['address'] ?? null), 'notes' => filled($input['about'] ?? null) ? 'From the application: '.trim($input['about']) : null,
                'active' => false, 'application_status' => 'pending', 'applied_at' => now(), 'created_by' => null,
            ])->save();

            return $vendor;
        });
        $this->storeCertificate($request, $vendor);
        CrmNotification::send($this->reviewers(), null, 'vendor.application', 'New subcontractor application', "{$vendor->name} · {$vendor->trade}", "/admin/vendors/{$vendor->id}");

        return $done;
    }

    /** approve makes the applicant an active subcontractor; reject keeps the record, inactive. */
    public function review(Request $request, int $vendor): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $decision = $request->validate(['decision' => ['required', Rule::in(['approve', 'reject'])]])['decision'];
        $record = DB::transaction(function () use ($request, $vendor, $decision): Vendor {
            $record = Vendor::query()->lockForUpdate()->findOrFail($vendor);
            abort_if($record->application_status === null, 409, 'This vendor did not apply through the form.');
            abort_if($record->application_status === ($decision === 'approve' ? 'approved' : 'rejected'), 409, 'This application already has that decision.');
            $record->forceFill([
                'application_status' => $decision === 'approve' ? 'approved' : 'rejected',
                'active' => $decision === 'approve',
                'reviewed_by' => $request->user()->id, 'reviewed_at' => now(),
            ])->save();

            return $record;
        }, 3);

        return response()->json(['data' => ['id' => $record->id, 'application_status' => $record->application_status, 'active' => $record->active]]);
    }

    private function storeCertificate(Request $request, Vendor $vendor): void
    {
        $upload = $request->file('certificate');
        if ($upload === null) {
            return;
        }
        $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $upload->getClientOriginalName()) ?? ''), 160, '');
        $file = new VendorFile([
            'vendor_id' => $vendor->id,
            'name' => 'Application · '.($name !== '' && $name !== '.' && $name !== '..' ? $name : 'certificate'),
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
    }

    /** @return list<int> */
    private function reviewers(): array
    {
        return User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::PURCHASING_MANAGE)))
            ->pluck('id')->all();
    }
}
