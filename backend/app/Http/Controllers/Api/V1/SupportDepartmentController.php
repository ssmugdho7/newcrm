<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\SupportDepartment;
use App\Models\SupportTicket;
use App\Support\Phrases;
use App\Support\SupportMailIntake;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Support departments. Customers see the names of departments that aren't hidden, to pick one on a new ticket.
 * Staff see every department with its members; administrators manage them.
 */
class SupportDepartmentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user->isStaff()) {
            Gate::authorize('create', SupportTicket::class);

            return response()->json(['data' => SupportDepartment::query()->where('hidden_from_customers', false)->orderBy('name')->get(['id', 'name'])
                ->map(fn (SupportDepartment $department) => ['id' => $department->id, 'name' => $department->name])->all()]);
        }

        return response()->json(['data' => SupportDepartment::query()->with('members:id,name')->withCount('tickets')->orderBy('name')->get()
            ->map(fn (SupportDepartment $department) => $this->present($department, Gate::allows('manage-crm')))->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $department = DB::transaction(function () use ($request): SupportDepartment {
            $input = $this->input($request);
            $department = SupportDepartment::query()->make($input['fields'])->forceFill($input['secret']);
            $department->save();
            $department->members()->sync($input['members']);

            return $department;
        });

        return response()->json(['data' => $this->present($department->load('members:id,name')->loadCount('tickets'))], 201);
    }

    public function update(Request $request, SupportDepartment $department): JsonResponse
    {
        Gate::authorize('manage-crm');
        DB::transaction(function () use ($request, $department): void {
            $input = $this->input($request, $department);
            // What a change leaves out stays as it is, such as the mailbox when only the name is new.
            $department->fill(array_intersect_key($input['fields'], $request->all()))->forceFill($input['secret'])->save();
            if ($request->has('member_ids')) {
                $department->members()->sync($input['members']);
            }
        });

        return response()->json(['data' => $this->present($department->load('members:id,name')->loadCount('tickets'))]);
    }

    /** Reads the mailbox now, the same way the five-minute schedule does, so an administrator can test the settings. */
    public function checkMail(Request $request, SupportDepartment $department, SupportMailIntake $intake): JsonResponse
    {
        Gate::authorize('manage-crm');
        if (! $department->mailConfigured()) {
            throw ValidationException::withMessages(['imap_host' => 'Save the mailbox host, user name and password first.']);
        }
        $counts = $intake->fetch($department);

        return response()->json(['data' => $this->present($department->refresh()->load('members:id,name')->loadCount('tickets')), 'counts' => $counts]);
    }

    /** Its tickets stay, with no department. */
    public function destroy(Request $request, SupportDepartment $department): Response
    {
        Gate::authorize('manage-crm');
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $department->delete();

        return response()->noContent();
    }

    /** @return array{fields: array<string, mixed>, secret: array<string, ?string>, members: list<int>} */
    private function input(Request $request, ?SupportDepartment $department = null): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('support_departments', 'name')->ignore($department?->id)],
            'email' => ['nullable', 'email', 'max:254'],
            'hidden_from_customers' => ['sometimes', 'boolean'],
            'member_ids' => ['sometimes', 'list', 'max:200'],
            'member_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])],
            // Email intake. The password is write-only: leave it out to keep the saved one.
            'mail_enabled' => ['sometimes', 'boolean'],
            'imap_host' => ['nullable', 'string', 'max:255', 'regex:/\A[A-Za-z0-9.-]+\z/', 'required_if_accepted:mail_enabled'],
            'imap_port' => ['nullable', 'integer', 'between:1,65535'],
            'imap_encryption' => ['nullable', Rule::in(SupportDepartment::ENCRYPTIONS)],
            'imap_username' => ['nullable', 'string', 'max:254', 'required_if_accepted:mail_enabled'],
            'imap_password' => ['nullable', 'string', 'max:255'],
            'imap_folder' => ['nullable', 'string', 'max:120', 'regex:/\A[^\x00-\x1F]+\z/'],
            'imap_delete_after_import' => ['sometimes', 'boolean'],
            'imap_password_clear' => ['sometimes', 'boolean'],
        ], ['imap_host.regex' => 'Enter a host name like mail.example.com.']);
        $clear = (bool) ($input['imap_password_clear'] ?? false) && blank($input['imap_password'] ?? null);
        if (($input['mail_enabled'] ?? false) && blank($input['imap_password'] ?? null) && ($clear || blank($department?->imap_password))) {
            throw ValidationException::withMessages(['imap_password' => 'Enter the mailbox password.']);
        }

        return [
            'fields' => ['name' => trim($input['name']), 'email' => $input['email'] ?? null, 'hidden_from_customers' => (bool) ($input['hidden_from_customers'] ?? false),
                'mail_enabled' => (bool) ($input['mail_enabled'] ?? false), 'imap_host' => $input['imap_host'] ?? null, 'imap_port' => $input['imap_port'] ?? null,
                'imap_encryption' => $input['imap_encryption'] ?? null, 'imap_username' => $input['imap_username'] ?? null, 'imap_folder' => $input['imap_folder'] ?? null,
                'imap_delete_after_import' => (bool) ($input['imap_delete_after_import'] ?? false)],
            // Not mass-assignable: only set when typed, or cleared on purpose.
            'secret' => filled($input['imap_password'] ?? null) ? ['imap_password' => $input['imap_password']] : ($clear ? ['imap_password' => null] : []),
            'members' => array_map('intval', $input['member_ids'] ?? []),
        ];
    }

    /** @return array<string, mixed> */
    private function present(SupportDepartment $department, bool $withMail = true): array
    {
        return [
            'id' => $department->id,
            'name' => $department->name,
            'email' => $department->email,
            'hidden_from_customers' => $department->hidden_from_customers,
            'members' => $department->members->map(fn ($member) => ['id' => $member->id, 'name' => $member->name])->all(),
            'tickets_count' => (int) $department->tickets_count,
            // Mailbox settings are for administrators; the password never leaves the server.
            'mail' => ! $withMail ? null : [
                'enabled' => $department->mail_enabled, 'host' => $department->imap_host, 'port' => $department->imap_port,
                'encryption' => $department->imap_encryption, 'username' => $department->imap_username, 'folder' => $department->imap_folder,
                'delete_after_import' => $department->imap_delete_after_import, 'password_set' => filled($department->imap_password),
                'checked_at' => $department->mail_checked_at?->toISOString(), 'error' => Phrases::error($department->mail_error),
            ],
        ];
    }
}
