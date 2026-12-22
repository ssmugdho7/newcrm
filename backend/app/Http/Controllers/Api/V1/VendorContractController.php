<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CompanyProfile;
use App\Models\CrmNotification;
use App\Models\Project;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorContract;
use App\Models\VendorContractTemplate;
use App\Notifications\VendorContractMail;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\SignatureImage;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Subcontractor contracts (legacy Smart Source contracts). Staff with purchasing.view read them;
 * purchasing.manage writes, sends, countersigns and cancels. The subcontractor reads and signs
 * through a private link without signing in.
 */
class VendorContractController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $input = $request->validate([
            'vendor_id' => ['nullable', 'integer', 'min:1'],
            'status' => ['nullable', Rule::in(VendorContract::STATUSES)],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = VendorContract::query()->with(['vendor:id,name', 'project:id,name']);
        foreach (['vendor_id', 'status'] as $field) {
            if (isset($input[$field])) {
                $query->where($field, $input[$field]);
            }
        }
        $page = $query->latest('id')->paginate(25)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (VendorContract $contract) => $this->summary($contract))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /** Vendors, projects and templates for the contract form. */
    public function options(): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);

        return response()->json(['data' => [
            'vendors' => Vendor::query()->where('active', true)->orderBy('name')->get(['id', 'name', 'type'])->all(),
            'projects' => Project::query()->latest('id')->limit(300)->get(['id', 'name'])->all(),
            'templates' => VendorContractTemplate::query()->orderBy('name')->get(['id', 'name'])->all(),
            'placeholders' => VendorContractTemplate::PLACEHOLDERS,
        ]]);
    }

    public function show(int $contract): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);

        return response()->json(['data' => $this->detail(VendorContract::query()->findOrFail($contract))]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $this->validated($request, true);
        $vendor = Vendor::query()->where('active', true)->find($input['vendor_id']);
        if ($vendor === null) {
            throw ValidationException::withMessages(['vendor_id' => 'Pick an active subcontractor or supplier.']);
        }
        $project = isset($input['project_id']) ? Project::query()->findOrFail($input['project_id']) : null;
        $body = trim((string) ($input['body'] ?? ''));
        if ($body === '' && isset($input['template_id'])) {
            $template = VendorContractTemplate::query()->findOrFail($input['template_id']);
            $body = $this->fill($template->body, $vendor, $project, $input);
        }
        if ($body === '') {
            throw ValidationException::withMessages(['body' => 'Write the contract terms, or start from a template.']);
        }
        $contract = new VendorContract;
        $contract->forceFill([
            'vendor_id' => $vendor->id, 'project_id' => $project?->id, 'template_id' => $input['template_id'] ?? null,
            'title' => trim($input['title']), 'body' => $body, 'value_cents' => $this->cents($input['value'] ?? null),
            'starts_on' => $input['starts_on'] ?? null, 'ends_on' => $input['ends_on'] ?? null,
            'status' => 'draft', 'created_by' => $request->user()->id,
        ])->save();

        return response()->json(['data' => $this->detail($contract)], 201);
    }

    /** Only drafts change; send it back to draft first to edit a sent one. */
    public function update(Request $request, int $contract): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $this->validated($request, false);
        $record = DB::transaction(function () use ($contract, $input): VendorContract {
            $record = $this->lockRevision($contract, (int) $input['revision']);
            abort_unless($record->status === 'draft', 409, 'Only a draft can be edited. Withdraw it to make changes.');
            if (isset($input['project_id'])) {
                Project::query()->findOrFail($input['project_id']);
            }
            $body = trim((string) ($input['body'] ?? ''));
            if ($body === '') {
                throw ValidationException::withMessages(['body' => 'Write the contract terms.']);
            }
            $record->forceFill([
                'project_id' => $input['project_id'] ?? null, 'title' => trim($input['title']), 'body' => $body,
                'value_cents' => $this->cents($input['value'] ?? null), 'starts_on' => $input['starts_on'] ?? null, 'ends_on' => $input['ends_on'] ?? null,
                'revision' => $record->revision + 1,
            ])->save();

            return $record;
        }, 3);

        return response()->json(['data' => $this->detail($record)]);
    }

    /**
     * send: makes a new private link and emails it when asked. withdraw: back to draft, the old
     * link stops working. cancel: withdrawn for good (a signed contract can be cancelled too).
     */
    public function transition(Request $request, int $contract): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate([
            'action' => ['required', Rule::in(['send', 'withdraw', 'cancel'])],
            'revision' => ['required', 'integer', 'min:1'],
            'email' => ['sometimes', 'boolean'],
        ]);
        $record = DB::transaction(function () use ($contract, $input): VendorContract {
            $record = $this->lockRevision($contract, (int) $input['revision']);
            $values = match ($input['action']) {
                'send' => $record->status === 'draft' ? ['status' => 'sent', 'sent_at' => now(), 'public_hash' => Str::random(40)] : null,
                'withdraw' => $record->status === 'sent' ? ['status' => 'draft', 'public_hash' => null] : null,
                'cancel' => in_array($record->status, ['draft', 'sent', 'signed'], true) ? ['status' => 'cancelled', 'public_hash' => null] : null,
            };
            abort_if($values === null, 409, 'This contract can\'t do that in its current state.');
            $record->forceFill($values + ['revision' => $record->revision + 1])->save();

            return $record;
        }, 3);
        $emailed = false;
        if ($input['action'] === 'send' && ($input['email'] ?? false)) {
            $emailed = $this->email($record);
        }

        return response()->json(['data' => $this->detail($record->refresh()), 'emailed' => $emailed]);
    }

    /** The company's signature, once, on a contract that is out for signature or signed. */
    public function countersign(Request $request, int $contract): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'name' => ['required', 'string', 'max:120'],
            'signature' => ['required', 'string', 'max:700000'],
        ]);
        SignatureImage::check($input['signature']);
        $record = DB::transaction(function () use ($request, $contract, $input): VendorContract {
            $record = $this->lockRevision($contract, (int) $input['revision']);
            abort_unless(in_array($record->status, ['sent', 'signed'], true) && $record->company_signed_at === null, 409, 'This contract can\'t be countersigned now.');
            $record->forceFill([
                'company_signer_name' => trim($input['name']), 'company_signature' => $input['signature'], 'company_signed_by' => $request->user()->id,
                'company_signed_at' => now(), 'revision' => $record->revision + 1,
            ])->save();

            return $record;
        }, 3);

        return response()->json(['data' => $this->detail($record)]);
    }

    /** Drafts and cancelled contracts can be deleted; signed ones are a record. */
    public function destroy(Request $request, int $contract): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this contract.']);
        }
        DB::transaction(function () use ($contract, $input): void {
            $record = $this->lockRevision($contract, (int) $input['revision']);
            abort_unless(in_array($record->status, ['draft', 'cancelled', 'declined'], true) && $record->vendor_signed_at === null, 409, 'Cancel it first. A signed contract can\'t be deleted.');
            $record->delete();
        }, 3);

        return response()->noContent();
    }

    public function publicShow(int $contract, string $hash): JsonResponse
    {
        return response()->json(['data' => $this->publicView($this->publicRecord($contract, $hash))]);
    }

    /** The subcontractor accepts (typed name and drawn signature) or declines, once. */
    public function publicAnswer(Request $request, int $contract, string $hash): JsonResponse
    {
        $record = $this->publicRecord($contract, $hash);
        $input = $request->validate([
            'decision' => ['required', Rule::in(['accept', 'decline'])],
            'name' => ['required_if:decision,accept', 'nullable', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:254'],
            'signature' => ['required_if:decision,accept', 'nullable', 'string', 'max:700000'],
            'agree' => ['required_if:decision,accept', 'accepted_if:decision,accept'],
        ]);
        $accept = $input['decision'] === 'accept';
        if ($accept) {
            SignatureImage::check((string) $input['signature']);
        }
        $updated = DB::transaction(function () use ($record, $input, $accept, $request): VendorContract {
            $locked = VendorContract::query()->lockForUpdate()->findOrFail($record->id);
            abort_unless($locked->awaitsVendor(), 409, 'This contract was already answered or withdrawn.');
            $locked->forceFill(($accept ? [
                'status' => 'signed', 'vendor_signed_at' => now(), 'vendor_signer_name' => trim((string) $input['name']), 'vendor_signature' => $input['signature'],
            ] : ['status' => 'declined', 'declined_at' => now()]) + [
                'vendor_signer_email' => $input['email'] ?? null, 'vendor_signer_ip' => $request->ip(), 'revision' => $locked->revision + 1,
            ])->save();

            return $locked;
        }, 3);
        $vendorName = $updated->vendor?->name ?? 'The subcontractor';
        CrmNotification::send(array_filter([$updated->created_by]), null, 'vendor_contract',
            "{$vendorName} ".($accept ? 'signed' : 'declined')." subcontract {$updated->number()}", $updated->title, "/admin/vendor-contracts/{$updated->id}");

        return response()->json(['data' => $this->publicView($updated)]);
    }

    private function publicRecord(int $contract, string $hash): VendorContract
    {
        $record = VendorContract::query()->whereNotNull('public_hash')->whereIn('status', ['sent', 'signed', 'declined'])->find($contract);
        abort_unless($record !== null && hash_equals((string) $record->public_hash, $hash), 404);

        return $record;
    }

    private function email(VendorContract $record): bool
    {
        $email = $record->vendor?->email;
        if (! is_string($email) || $email === '') {
            return false;
        }
        Notification::route('mail', [$email => $record->vendor->name])->notify((new VendorContractMail($record))->locale(User::languageOfEmail($email)));
        $record->forceFill(['last_emailed_at' => now()])->saveQuietly();

        return true;
    }

    private function lockRevision(int $contract, int $revision): VendorContract
    {
        $record = VendorContract::query()->lockForUpdate()->findOrFail($contract);
        abort_unless($record->revision === $revision, 409, 'This contract changed since you opened it. Reload and try again.');

        return $record;
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, bool $creating): array
    {
        return $request->validate([
            'vendor_id' => $creating ? ['required', 'integer', 'min:1'] : ['prohibited'],
            'template_id' => $creating ? ['nullable', 'integer', 'exists:vendor_contract_templates,id'] : ['prohibited'],
            'revision' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
            'project_id' => ['nullable', 'integer', 'min:1'],
            'title' => ['required', 'string', 'max:180'],
            'body' => ['nullable', 'string', 'max:60000'],
            'value' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'starts_on' => ['nullable', 'date_format:Y-m-d'],
            'ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:starts_on'],
        ]);
    }

    private function cents(mixed $value): int
    {
        return $value === null || $value === '' ? 0 : (int) round(((float) $value) * 100);
    }

    /** Template placeholders filled from the vendor, project and contract values. */
    private function fill(string $body, Vendor $vendor, ?Project $project, array $input): string
    {
        $day = fn (?string $value): string => $value ? CarbonImmutable::parse($value)->format('F j, Y') : '';

        return strtr($body, [
            '{company_name}' => (string) (CompanyProfile::current()->name ?: config('app.name')),
            '{vendor_name}' => $vendor->name, '{vendor_contact}' => (string) $vendor->contact_name, '{vendor_trade}' => (string) $vendor->trade,
            '{project_name}' => (string) $project?->name,
            '{contract_value}' => '$'.number_format($this->cents($input['value'] ?? null) / 100, 2),
            '{start_date}' => $day($input['starts_on'] ?? null), '{end_date}' => $day($input['ends_on'] ?? null),
            '{today}' => BusinessDay::today()->format('F j, Y'),
        ]);
    }

    /** @return array<string, mixed> */
    private function summary(VendorContract $contract): array
    {
        return [
            'id' => $contract->id, 'number' => $contract->number(), 'title' => $contract->title, 'status' => $contract->status,
            'value_cents' => $contract->value_cents, 'starts_on' => $contract->starts_on?->toDateString(), 'ends_on' => $contract->ends_on?->toDateString(),
            'vendor' => $contract->vendor ? ['id' => $contract->vendor->id, 'name' => $contract->vendor->name] : null,
            'project' => $contract->project ? ['id' => $contract->project->id, 'name' => $contract->project->name] : null,
            'vendor_signed_at' => $contract->vendor_signed_at?->toIso8601String(), 'company_signed_at' => $contract->company_signed_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function detail(VendorContract $contract): array
    {
        $contract->loadMissing(['vendor:id,name,email,contact_name', 'project:id,name', 'creator:id,name']);

        return $this->summary($contract) + [
            'body' => $contract->body, 'revision' => $contract->revision,
            'vendor_email' => $contract->vendor?->email,
            'sent_at' => $contract->sent_at?->toIso8601String(), 'last_emailed_at' => $contract->last_emailed_at?->toIso8601String(),
            // Staff need the link to share it; it is regenerated on every send.
            'public_path' => $contract->awaitsVendor() || ($contract->public_hash !== null && $contract->status === 'signed') ? $contract->publicPath() : null,
            'vendor_signer_name' => $contract->vendor_signer_name, 'vendor_signer_email' => $contract->vendor_signer_email,
            'vendor_signature' => $contract->vendor_signature, 'declined_at' => $contract->declined_at?->toIso8601String(),
            'company_signer_name' => $contract->company_signer_name, 'company_signature' => $contract->company_signature,
            'created_by' => $contract->creator ? ['id' => $contract->creator->id, 'name' => $contract->creator->name] : null,
        ];
    }

    /** What the subcontractor sees: no staff names, emails or internal links. */
    private function publicView(VendorContract $contract): array
    {
        $contract->loadMissing(['vendor:id,name', 'project:id,name']);
        $company = CompanyProfile::current();

        return [
            'id' => $contract->id, 'number' => $contract->number(), 'title' => $contract->title, 'status' => $contract->status,
            'body' => $contract->body, 'value_cents' => $contract->value_cents,
            'starts_on' => $contract->starts_on?->toDateString(), 'ends_on' => $contract->ends_on?->toDateString(),
            'company' => $company->name ?: config('app.name'),
            'vendor' => $contract->vendor?->name, 'project' => $contract->project?->name,
            'vendor_signer_name' => $contract->vendor_signer_name, 'vendor_signed_at' => $contract->vendor_signed_at?->toIso8601String(),
            'vendor_signature' => $contract->vendor_signature,
            'company_signer_name' => $contract->company_signer_name, 'company_signed_at' => $contract->company_signed_at?->toIso8601String(),
            'company_signature' => $contract->company_signature,
            'can_answer' => $contract->awaitsVendor(),
        ];
    }
}
