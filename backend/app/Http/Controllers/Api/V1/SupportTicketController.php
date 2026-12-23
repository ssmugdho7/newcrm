<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\SupportTicketStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\RecordTag;
use App\Models\SupportAttachment;
use App\Models\SupportReply;
use App\Models\SupportTicket;
use App\Models\User;
use App\Notifications\TicketAnswered;
use App\Support\Assignees;
use App\Support\CustomerMail;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use App\Support\Telegram\TelegramAlerts;
use App\Support\UploadTypes;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class SupportTicketController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', SupportTicket::class);
        $input = $request->validate([
            'status' => ['sometimes', Rule::enum(SupportTicketStatus::class)],
            'priority' => ['sometimes', Rule::in(SupportTicket::PRIORITIES)],
            'department' => ['sometimes', 'integer', 'min:1'],
            'tag' => ['sometimes', 'nullable', 'string', 'max:40'],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'customer' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:999999'],
        ]);
        $query = SupportTicket::query()->visibleTo($request->user());
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        RecordTag::filter($query, $request->user(), $input['tag'] ?? null, 'ticket');
        if (isset($input['department'])) {
            $query->where('support_department_id', $input['department']);
        }
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $number = preg_match('/\A#?(\d{1,15})\z/', trim($input['q']), $found) ? (int) $found[1] : null;
            $query->where(fn (Builder $any) => $any->whereLike('subject', $match)
                ->when($number !== null, fn (Builder $byNumber) => $byNumber->orWhere('id', $number))
                ->orWhereHas('contact', fn (Builder $contact) => $contact->where(fn (Builder $person) => $person->whereLike('name', $match)->orWhereLike('email', $match))));
        }
        foreach (['status', 'priority'] as $filter) {
            if (isset($input[$filter])) {
                $query->where($filter, $input[$filter]);
            }
        }

        $page = $query->with(['contact:id,name', 'assignees:id,name', 'department:id,name'])->latest('updated_at')->orderByDesc('id')->paginate(20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (SupportTicket $ticket) => $this->summary($ticket, $request->user())),
            'meta' => $this->meta($page),
        ]);
    }

    /** Customers open their own tickets; support managers can open one for a contact (a phone call, say). */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $staff = $user->isStaff();
        if ($staff) {
            Gate::authorize(Permissions::SUPPORT_MANAGE);
        } else {
            Gate::authorize('create', SupportTicket::class);
        }
        $input = $request->validate([
            'subject' => ['required', 'string', 'max:160'],
            'message' => ['required', 'string', 'max:10000'],
            'priority' => ['sometimes', Rule::in(SupportTicket::PRIORITIES)],
            // Customers choose among departments that aren't hidden from them.
            'support_department_id' => ['sometimes', 'nullable', 'integer', Rule::exists('support_departments', 'id')->when(! $staff, fn ($rule) => $rule->where('hidden_from_customers', false))],
            ...$this->attachmentRules(),
            // Customers can only open tickets for themselves; any contact or assignee they send is ignored.
            ...($staff ? ['contact_id' => ['required', 'integer'], ...Assignees::rules(single: 'assigned_to')] : []),
        ]);
        $contact = $staff
            ? User::query()->where('role', UserRole::Customer)->whereNotNull('customer_account_id')->whereNull('disabled_at')->find($input['contact_id'])
                ?? throw ValidationException::withMessages(['contact_id' => 'Choose an active customer contact.'])
            : $user;
        $stored = $this->storeFiles($request);
        try {
            $ticket = DB::transaction(function () use ($input, $user, $contact, $staff, $stored): SupportTicket {
                $ticket = new SupportTicket([
                    'subject' => $input['subject'],
                    'customer_account_id' => $contact->customer_account_id,
                    'contact_id' => $contact->id,
                    'status' => $staff ? SupportTicketStatus::AwaitingCustomer : SupportTicketStatus::Open,
                    'priority' => $input['priority'] ?? 'normal',
                    'support_department_id' => $input['support_department_id'] ?? null,
                ]);
                $ticket->opened_by = $staff ? $user->id : null;
                $ticket->save();
                if ($staff) {
                    $ticket->assignTo(Assignees::from($input) ?? []);
                }
                $reply = $ticket->replies()->create(['author_id' => $user->id, 'from_staff' => $staff, 'message' => $input['message']]);
                $this->attach($ticket, $reply, $user, $stored);

                return $ticket;
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete(array_map(fn (array $file) => 'support-attachments/'.$file['blob_id'], $stored));

            throw $error;
        }

        if ($staff) {
            if ($contact->email_notifications && $contact->hasPortalPermission(PortalPermissions::SUPPORT)) {
                $contact->notify(new TicketAnswered($ticket, $input['message']));
            }
            if ($assigned = $ticket->activeAssigneeIds()) {
                CrmNotification::send($assigned, $user, 'ticket.assigned', "{$user->name} assigned you {$ticket->subject}", null, "/admin/support/{$ticket->id}");
            }
        } else {
            CrmNotification::send($this->watchers($ticket), $user, 'ticket.created',
                "New ticket from {$user->name}: {$ticket->subject}", Str::limit($input['message'], 200), "/admin/support/{$ticket->id}");
            TelegramAlerts::notify('ticket_created', "New ticket: {$ticket->subject}", "From {$user->name} in the portal", "/admin/support/{$ticket->id}");
        }

        return response()->json(['data' => $this->summary($ticket, $user)], 201);
    }

    /** Contacts a support manager can open a ticket for. */
    public function contacts(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SUPPORT_MANAGE);
        $q = $request->validate(['q' => ['sometimes', 'nullable', 'string', 'max:100']])['q'] ?? null;
        $contacts = User::query()->where('role', UserRole::Customer)->whereNotNull('customer_account_id')->whereNull('disabled_at')
            ->when(filled($q), fn ($query) => $query->where(fn ($inner) => $inner->where('name', 'like', '%'.$q.'%')->orWhere('email', 'like', '%'.$q.'%')))
            ->orderBy('name')->limit(50)->get(['id', 'name', 'email', 'customer_account_id']);
        $accounts = CustomerAccount::query()->whereIn('id', $contacts->pluck('customer_account_id')->unique())->pluck('name', 'id');

        return response()->json(['data' => $contacts->map(fn (User $contact) => [
            'id' => $contact->id, 'name' => $contact->name, 'email' => $contact->email, 'account' => $accounts[$contact->customer_account_id] ?? null,
        ])->all()]);
    }

    public function attachment(Request $request, int $id, int $attachment): StreamedResponse
    {
        Gate::authorize('viewAny', SupportTicket::class);
        $ticket = SupportTicket::visibleTo($request->user())->findOrFail($id);
        $file = $ticket->attachments()->findOrFail($attachment);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($file->storagePath()), 404);

        return $disk->download($file->storagePath(), $file->name, [
            'Content-Type' => 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        Gate::authorize('viewAny', SupportTicket::class);
        $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:999999']]);
        $user = $request->user();
        $ticket = SupportTicket::visibleTo($user)->with(['contact:id,name', 'assignees:id,name', 'department:id,name'])->findOrFail($id);
        $page = $ticket->replies()->with('author:id,name')->orderByDesc('id')->paginate(30);
        $files = $ticket->attachments()->orderBy('id')->get(['id', 'support_reply_id', 'name', 'size']);
        $byReply = $files->groupBy('support_reply_id');
        $list = fn ($items) => collect($items)->map(fn (SupportAttachment $file) => ['id' => $file->id, 'name' => $file->name, 'size' => $file->size])->values()->all();

        return response()->json([
            'data' => $this->summary($ticket, $user) + ['attachments' => $list($byReply->get('', []))],
            'replies' => $page->getCollection()->reverse()->values()->map(fn (SupportReply $reply) => [
                'id' => $reply->id,
                'author' => $reply->from_staff && ! $user->isStaff() ? 'Support team' : ($reply->author?->name ?? 'Former user'),
                'from_staff' => $reply->from_staff,
                'message' => $reply->message,
                'created_at' => $reply->created_at->toISOString(),
                'attachments' => $list($byReply->get($reply->id, [])),
            ]),
            'meta' => $this->meta($page),
        ]);
    }

    public function reply(Request $request, int $id): JsonResponse
    {
        Gate::authorize('viewAny', SupportTicket::class);
        $input = $request->validate(['message' => ['required', 'string', 'max:10000'], ...$this->attachmentRules()]);
        $user = $request->user();
        $stored = $this->storeFiles($request);

        try {
            $reply = DB::transaction(function () use ($user, $id, $input, $stored): SupportReply {
                $ticket = SupportTicket::visibleTo($user)->lockForUpdate()->findOrFail($id);
                if ($ticket->status === SupportTicketStatus::Closed) {
                    throw ValidationException::withMessages(['message' => 'Reopen the ticket before adding a reply.']);
                }

                $reply = $ticket->replies()->create([
                    'author_id' => $user->id,
                    'from_staff' => $user->isStaff(),
                    'message' => $input['message'],
                ]);

                $ticket->status = $user->isStaff() ? SupportTicketStatus::AwaitingCustomer : SupportTicketStatus::Open;
                $ticket->save();
                $ticket->touch();
                $this->attach($ticket, $reply, $user, $stored);

                return $reply;
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete(array_map(fn (array $file) => 'support-attachments/'.$file['blob_id'], $stored));

            throw $error;
        }

        $ticket = SupportTicket::query()->with('contact')->findOrFail($id);
        if ($user->isStaff()) {
            $contact = $ticket->contact;
            if ($contact && $contact->email_notifications && ! $contact->isDisabled() && $contact->hasPortalPermission(PortalPermissions::SUPPORT)) {
                $contact->notify(new TicketAnswered($ticket, $input['message']));
            }
        } else {
            $staff = $ticket->activeAssigneeIds() ?: $this->watchers($ticket);
            CrmNotification::send($staff, $user, 'ticket.reply', "{$user->name} replied to {$ticket->subject}",
                Str::limit($input['message'], 200), "/admin/support/{$ticket->id}");
        }

        return response()->json(['data' => ['id' => $reply->id]], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'status' => ['sometimes', 'required', Rule::enum(SupportTicketStatus::class)],
            'priority' => ['sometimes', 'required', Rule::in(SupportTicket::PRIORITIES)],
            'support_department_id' => ['sometimes', 'nullable', 'integer', Rule::exists('support_departments', 'id')],
            ...Assignees::rules(DB::table('support_ticket_assignees')->where('support_ticket_id', $id)->pluck('user_id')->all(), 'assigned_to'),
        ]);
        if ($input === []) {
            throw ValidationException::withMessages(['status' => 'Choose a status or an assignee.']);
        }
        $user = $request->user();
        $assignees = Assignees::from($input);
        if ($assignees !== null || array_key_exists('support_department_id', $input)) {
            Gate::authorize(Permissions::SUPPORT_MANAGE);
        }

        $added = [];
        $ticket = DB::transaction(function () use ($user, $id, $input, $assignees, &$added): SupportTicket {
            $ticket = SupportTicket::visibleTo($user)->lockForUpdate()->findOrFail($id);
            Gate::authorize('manage', $ticket);
            $ticket->fill(Arr::except($input, ['assignee_ids', 'assigned_to']))->save();
            if ($assignees !== null) {
                $added = $ticket->assignTo($assignees);
            }

            return $ticket;
        });
        if ($added !== []) {
            CrmNotification::send($added, $user, 'ticket.assigned', "{$user->name} assigned you {$ticket->subject}", null, "/admin/support/{$ticket->id}");
        }

        return response()->json(['data' => $this->summary($ticket->load(['contact:id,name', 'assignees:id,name', 'department:id,name']), $user)]);
    }

    public function destroy(Request $request, int $id): Response
    {
        Gate::authorize(Permissions::SUPPORT_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(fn () => SupportTicket::query()->lockForUpdate()->findOrFail($id)->moveToTrash($request->user()));

        return response()->noContent();
    }

    private function summary(SupportTicket $ticket, User $user): array
    {
        $data = [
            'id' => $ticket->id,
            'subject' => $ticket->subject,
            'status' => $ticket->status->value,
            'priority' => $ticket->priority ?? 'normal',
            'created_at' => $ticket->created_at->toISOString(),
            'updated_at' => $ticket->updated_at->toISOString(),
            'department' => $ticket->department ? ['id' => $ticket->department->id, 'name' => $ticket->department->name] : null,
        ];
        if ($user->isStaff()) {
            $data['contact'] = $ticket->contact?->name;
            $data += $ticket->assigneeSummary();
        }

        return $data;
    }

    /**
     * Who hears about a new or unassigned ticket: support managers and the ticket department's active members.
     *
     * @return list<int>
     */
    private function watchers(SupportTicket $ticket): array
    {
        $members = $ticket->support_department_id === null ? collect() : User::query()
            ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')
            ->whereIn('id', DB::table('support_department_user')->where('support_department_id', $ticket->support_department_id)->select('user_id'))
            ->pluck('id');

        return CustomerMail::supportManagers()->pluck('id')->merge($members)->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    /** @return array<string, list<mixed>> */
    private function attachmentRules(): array
    {
        return [
            'attachments' => ['sometimes', 'array', 'max:'.SupportAttachment::MAX_FILES],
            'attachments.*' => [UploadTypes::rule()],
        ];
    }

    /** @return list<array{name: string, blob_id: string, size: int}> */
    private function storeFiles(Request $request): array
    {
        $stored = [];
        foreach ($request->file('attachments', []) as $upload) {
            $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $upload->getClientOriginalName()) ?? ''), 180, '');
            $blob = (string) Str::uuid();
            if (! Storage::disk('local')->putFileAs('support-attachments', $upload, $blob)) {
                Storage::disk('local')->delete(array_map(fn (array $file) => 'support-attachments/'.$file['blob_id'], $stored));
                abort(503, 'The attachment could not be saved.');
            }
            $stored[] = ['name' => $name !== '' && $name !== '.' && $name !== '..' ? $name : 'Attachment', 'blob_id' => $blob, 'size' => (int) $upload->getSize()];
        }

        return $stored;
    }

    /** @param list<array{name: string, blob_id: string, size: int}> $stored */
    private function attach(SupportTicket $ticket, SupportReply $reply, User $user, array $stored): void
    {
        foreach ($stored as $file) {
            SupportAttachment::create($file + ['support_ticket_id' => $ticket->id, 'support_reply_id' => $reply->id, 'uploaded_by' => $user->id]);
        }
    }

    private function meta(LengthAwarePaginator $page): array
    {
        return ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()];
    }
}
