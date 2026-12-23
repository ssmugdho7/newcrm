<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\SupportTicketStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\RecordTag;
use App\Models\SupportAttachment;
use App\Models\SupportReply;
use App\Models\SupportTicket;
use App\Models\User;
use App\Support\Assignees;
use App\Support\CustomerMail;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use App\Support\TicketList;
use App\Support\TicketMail;
use App\Support\UploadTypes;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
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
        $input = $request->validate(TicketList::rules() + ['page' => ['sometimes', 'integer', 'min:1', 'max:999999'], 'per_page' => ['sometimes', 'integer', 'between:1,500']]);
        $user = $request->user();
        $query = SupportTicket::query()->visibleTo($user);
        TicketList::apply($query, $input, $user);
        TicketList::sort($query, $input);
        $page = self::forList($query)->paginate($input['per_page'] ?? 20)->withQueryString();
        $tags = $user->isStaff() ? RecordTag::namesFor('ticket', $page->getCollection()->modelKeys()) : [];

        return response()->json([
            'data' => $page->getCollection()->map(fn (SupportTicket $ticket) => $this->summary($ticket, $user) + ($user->isStaff() ? ['tags' => $tags[$ticket->id] ?? []] : [])),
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
            ...($staff ? [
                'contact_id' => ['required_without:guest_email', 'nullable', 'integer'],
                // Somebody who isn't a customer yet. They get and give answers by email.
                'guest_name' => ['nullable', 'required_with:guest_email', 'prohibits:contact_id', 'string', 'max:120'],
                'guest_email' => ['nullable', 'required_with:guest_name', 'prohibits:contact_id', 'email', 'max:254'],
                'tags' => ['sometimes', 'array', 'list', 'max:'.RecordTag::MAX],
                'tags.*' => ['string', 'max:40'],
                ...$this->detailRules(), ...Assignees::rules(single: 'assigned_to'),
            ] : []),
        ]);
        $guest = $staff && filled($input['guest_email'] ?? null);
        $contact = match (true) {
            $guest => null,
            $staff => User::query()->where('role', UserRole::Customer)->whereNotNull('customer_account_id')->whereNull('disabled_at')->find($input['contact_id'])
                ?? throw ValidationException::withMessages(['contact_id' => 'Choose an active customer contact.']),
            default => $user,
        };
        $details = $staff ? $this->details($user, $input, $contact?->customer_account_id) : [];
        $stored = $this->storeFiles($request);
        try {
            $ticket = DB::transaction(function () use ($input, $user, $contact, $staff, $guest, $details, $stored): SupportTicket {
                $ticket = new SupportTicket([
                    'subject' => $input['subject'],
                    'customer_account_id' => $contact?->customer_account_id,
                    'contact_id' => $contact?->id,
                    ...($guest ? ['guest_name' => trim($input['guest_name']), 'guest_email' => Str::lower(trim($input['guest_email']))] : []),
                    ...$details,
                    'status' => $staff ? SupportTicketStatus::AwaitingCustomer : SupportTicketStatus::Open,
                    'priority' => $input['priority'] ?? 'normal',
                    'support_department_id' => $input['support_department_id'] ?? null,
                ]);
                $ticket->opened_by = $staff ? $user->id : null;
                $ticket->save();
                if ($staff) {
                    $ticket->assignTo(Assignees::from($input) ?? []);
                    RecordTag::replace('ticket', $ticket->id, RecordTag::clean($input['tags'] ?? []));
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
            TicketMail::answered($ticket, $input['message'], $stored);
            if ($assigned = $ticket->activeAssigneeIds()) {
                CrmNotification::send($assigned, $user, 'ticket.assigned', "{$user->name} assigned you {$ticket->subject}", null, "/admin/support/{$ticket->id}");
            }
        } else {
            CrmNotification::send($this->watchers($ticket), $user, 'ticket.created',
                "New ticket from {$user->name}: {$ticket->subject}", Str::limit($input['message'], 200), "/admin/support/{$ticket->id}");
            TelegramAlerts::notify('ticket_created', "New ticket: {$ticket->subject}", "From {$user->name} in the portal", "/admin/support/{$ticket->id}");
        }

        return response()->json(['data' => $this->summary(self::forList(SupportTicket::query())->findOrFail($ticket->id), $user)], 201);
    }

    /** Contacts a support manager can open a ticket for. */
    public function contacts(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SUPPORT_MANAGE);
        $input = $request->validate(['q' => ['sometimes', 'nullable', 'string', 'max:100'], 'contact' => ['sometimes', 'nullable', 'integer'], 'customer' => ['sometimes', 'nullable', 'integer']]);
        $q = $input['q'] ?? null;
        $accountsNamed = CustomerAccount::query()->whereLike('name', '%'.$q.'%')->select('id');
        $contacts = User::query()->where('role', UserRole::Customer)->whereNotNull('customer_account_id')->whereNull('disabled_at')
            ->when(filled($q), fn ($query) => $query->where(fn ($inner) => $inner->where('name', 'like', '%'.$q.'%')->orWhere('email', 'like', '%'.$q.'%')->orWhereIn('customer_account_id', $accountsNamed)))
            ->when($input['contact'] ?? null, fn ($query, $id) => $query->whereKey($id))
            ->when($input['customer'] ?? null, fn ($query, $id) => $query->where('customer_account_id', $id))
            ->orderBy('name')->limit(50)->get(['id', 'name', 'email', 'customer_account_id']);
        $accounts = CustomerAccount::query()->whereIn('id', $contacts->pluck('customer_account_id')->unique())->pluck('name', 'id');

        return response()->json(['data' => $contacts->map(fn (User $contact) => [
            'id' => $contact->id, 'name' => $contact->name, 'email' => $contact->email, 'account' => $accounts[$contact->customer_account_id] ?? null, 'customer_account_id' => $contact->customer_account_id,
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
        $ticket = self::forList(SupportTicket::visibleTo($user))->with('mergedInto:id,subject')->findOrFail($id);
        $page = $ticket->replies()->with('author:id,name')->orderByDesc('id')->paginate(30);
        $files = $ticket->attachments()->orderBy('id')->get(['id', 'support_reply_id', 'name', 'size']);
        $byReply = $files->groupBy('support_reply_id');
        $list = fn ($items) => collect($items)->map(fn (SupportAttachment $file) => ['id' => $file->id, 'name' => $file->name, 'size' => $file->size])->values()->all();

        return response()->json([
            'data' => $this->summary($ticket, $user) + ['attachments' => $list($byReply->get('', []))]
                + ['merged_into' => $ticket->mergedInto ? ['id' => $ticket->mergedInto->id, 'subject' => $ticket->mergedInto->subject] : null]
                + ($user->isStaff() ? $this->forStaff($ticket, $user) : []),
            'replies' => $page->getCollection()->reverse()->values()->map(fn (SupportReply $reply) => [
                'id' => $reply->id,
                'author' => $reply->from_staff && ! $user->isStaff() ? 'Support team' : ($reply->author?->name ?? ($reply->from_staff ? null : $ticket->guest_name) ?? 'Former user'),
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
        $input = $request->validate(['message' => ['required', 'string', 'max:10000'], ...$this->attachmentRules(),
            // What the ticket becomes with a staff answer; it waits on the customer unless they say otherwise.
            'status' => ['sometimes', Rule::enum(SupportTicketStatus::class)]]);
        $user = $request->user();
        $stored = $this->storeFiles($request);

        try {
            $reply = DB::transaction(function () use ($user, $id, $input, $stored): SupportReply {
                $ticket = SupportTicket::visibleTo($user)->lockForUpdate()->findOrFail($id);
                if ($ticket->merged_into_id !== null) {
                    throw ValidationException::withMessages(['message' => 'This ticket was merged. Answer on the main ticket.']);
                }
                if ($ticket->status === SupportTicketStatus::Closed) {
                    throw ValidationException::withMessages(['message' => 'Reopen the ticket before adding a reply.']);
                }

                $reply = $ticket->replies()->create([
                    'author_id' => $user->id,
                    'from_staff' => $user->isStaff(),
                    'message' => $input['message'],
                ]);

                $ticket->status = $user->isStaff() ? SupportTicketStatus::from($input['status'] ?? SupportTicketStatus::AwaitingCustomer->value) : SupportTicketStatus::Open;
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
            TicketMail::answered($ticket, $input['message'], $stored);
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
            'subject' => ['sometimes', 'required', 'string', 'max:160'],
            ...$this->detailRules(),
            ...Assignees::rules(DB::table('support_ticket_assignees')->where('support_ticket_id', $id)->pluck('user_id')->all(), 'assigned_to'),
        ]);
        if ($input === []) {
            throw ValidationException::withMessages(['status' => 'Choose a status or an assignee.']);
        }
        $user = $request->user();
        if (isset($input['cc'])) {
            $input['cc'] = self::copies($input['cc']);
        }
        $assignees = Assignees::from($input);
        if ($assignees !== null || array_key_exists('support_department_id', $input)) {
            Gate::authorize(Permissions::SUPPORT_MANAGE);
        }

        $added = [];
        $ticket = DB::transaction(function () use ($user, $id, $input, $assignees, &$added): SupportTicket {
            $ticket = SupportTicket::visibleTo($user)->lockForUpdate()->findOrFail($id);
            Gate::authorize('manage', $ticket);
            if ($ticket->merged_into_id !== null && isset($input['status']) && $input['status'] !== SupportTicketStatus::Closed->value) {
                throw ValidationException::withMessages(['status' => 'This ticket was merged. Answer on the main ticket.']);
            }
            if (isset($input['project_id']) && (int) $input['project_id'] !== (int) $ticket->project_id) {
                $this->projectOf($user, (int) $input['project_id'], $ticket->customer_account_id);
            }
            $ticket->fill(Arr::except($input, ['assignee_ids', 'assigned_to']))->save();
            if ($assignees !== null) {
                $added = $ticket->assignTo($assignees);
            }

            return $ticket;
        });
        if ($added !== []) {
            CrmNotification::send($added, $user, 'ticket.assigned', "{$user->name} assigned you {$ticket->subject}", null, "/admin/support/{$ticket->id}");
        }

        return response()->json(['data' => $this->summary(self::forList(SupportTicket::query())->findOrFail($ticket->id), $user)]);
    }

    public function destroy(Request $request, int $id): Response
    {
        Gate::authorize(Permissions::SUPPORT_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(fn () => SupportTicket::query()->lockForUpdate()->findOrFail($id)->moveToTrash($request->user()));

        return response()->noContent();
    }

    /** @param Builder<SupportTicket> $query @return Builder<SupportTicket> */
    public static function forList(Builder $query): Builder
    {
        return $query->with(['contact:id,name,email', 'customerAccount:id,name', 'assignees:id,name', 'department:id,name', 'service:id,name', 'project:id,name'])
            ->withCount('replies')->withMax('replies', 'created_at');
    }

    /** The last answer from either side, or null while there is only the opening message. */
    public static function lastReply(SupportTicket $ticket): ?CarbonInterface
    {
        return (int) $ticket->replies_count > 1 ? Carbon::parse($ticket->replies_max_created_at) : null;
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
            $data['contact'] = $ticket->personName();
            $data['contact_email'] = $ticket->contact?->email ?? $ticket->guest_email;
            $data['guest'] = $ticket->contact_id === null;
            $data['customer'] = $ticket->customerAccount ? ['id' => $ticket->customerAccount->id, 'name' => $ticket->customerAccount->name] : null;
            $data['service'] = $ticket->service ? ['id' => $ticket->service->id, 'name' => $ticket->service->name] : null;
            $data['project'] = $ticket->project ? ['id' => $ticket->project->id, 'name' => $ticket->project->name] : null;
            $data['last_reply_at'] = self::lastReply($ticket)?->toISOString();
            $data['merged'] = $ticket->merged_into_id !== null;
            $data += $ticket->assigneeSummary();
        }

        return $data;
    }

    /** What the ticket's own page shows staff on top of the list. @return array<string, mixed> */
    private function forStaff(SupportTicket $ticket, User $user): array
    {
        $others = SupportTicket::query()->visibleTo($user)->whereKeyNot($ticket->id)
            ->when($ticket->contact_id !== null, fn (Builder $query) => $query->where('contact_id', $ticket->contact_id), fn (Builder $query) => $query->whereNull('contact_id')->where('guest_email', $ticket->guest_email))
            ->latest('updated_at')->limit(50)->get();

        return [
            'contact_id' => $ticket->contact_id,
            'cc' => $ticket->cc ?? [],
            'can_manage' => $user->can('manage', $ticket),
            'other_tickets' => $others->map(fn (SupportTicket $other): array => ['id' => $other->id, 'subject' => $other->subject, 'status' => $other->status->value,
                'updated_at' => $other->updated_at->toISOString(), 'merged_here' => $other->merged_into_id === $ticket->id, 'merged' => $other->merged_into_id !== null]),
        ];
    }

    /** @return array<string, list<mixed>> */
    private function detailRules(): array
    {
        return [
            'support_service_id' => ['sometimes', 'nullable', 'integer', Rule::exists('support_services', 'id')],
            'project_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'cc' => ['sometimes', 'nullable', 'array', 'list', 'max:10'],
            'cc.*' => ['required', 'email', 'max:254'],
        ];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array{support_service_id: ?int, project_id: ?int, cc: ?list<string>}
     */
    private function details(User $user, array $input, ?int $customer): array
    {
        return [
            'support_service_id' => $input['support_service_id'] ?? null,
            'project_id' => isset($input['project_id']) ? $this->projectOf($user, (int) $input['project_id'], $customer) : null,
            'cc' => self::copies($input['cc'] ?? []),
        ];
    }

    /** @param list<string> $emails @return ?list<string> */
    private static function copies(array $emails): ?array
    {
        return array_values(array_unique(array_map(fn (string $email): string => Str::lower(trim($email)), $emails))) ?: null;
    }

    /** A project this person can open, of the same customer. */
    private function projectOf(User $user, int $id, ?int $customer): int
    {
        $project = Project::query()->forStaff($user)->find($id);
        if ($project === null || $customer === null || (int) $project->customer_account_id !== $customer) {
            throw ValidationException::withMessages(['project_id' => 'Choose a project that belongs to this customer.']);
        }

        return $project->id;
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
