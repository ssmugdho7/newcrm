<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\SupportTicketStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\SupportReply;
use App\Models\SupportTicket;
use App\Models\User;
use App\Notifications\TicketAnswered;
use App\Support\CustomerMail;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SupportTicketController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', SupportTicket::class);
        $input = $request->validate([
            'status' => ['sometimes', Rule::enum(SupportTicketStatus::class)],
            'page' => ['sometimes', 'integer', 'min:1', 'max:999999'],
        ]);
        $query = SupportTicket::query()->visibleTo($request->user());
        if (isset($input['status'])) {
            $query->where('status', $input['status']);
        }

        $page = $query->with(['contact:id,name', 'assignee:id,name'])->latest('updated_at')->orderByDesc('id')->paginate(20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (SupportTicket $ticket) => $this->summary($ticket, $request->user())),
            'meta' => $this->meta($page),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', SupportTicket::class);
        $input = $request->validate([
            'subject' => ['required', 'string', 'max:160'],
            'message' => ['required', 'string', 'max:10000'],
        ]);
        $user = $request->user();
        $ticket = DB::transaction(function () use ($input, $user): SupportTicket {
            $ticket = SupportTicket::create([
                'subject' => $input['subject'],
                'customer_account_id' => $user->customer_account_id,
                'contact_id' => $user->id,
                'status' => SupportTicketStatus::Open,
            ]);

            $ticket->replies()->create([
                'author_id' => $user->id,
                'from_staff' => false,
                'message' => $input['message'],
            ]);

            return $ticket;
        });

        CrmNotification::send(CustomerMail::supportManagers()->pluck('id'), $user, 'ticket.created',
            "New ticket from {$user->name}: {$ticket->subject}", Str::limit($input['message'], 200), "/admin/support/{$ticket->id}");

        return response()->json(['data' => $this->summary($ticket, $user)], 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        Gate::authorize('viewAny', SupportTicket::class);
        $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:999999']]);
        $user = $request->user();
        $ticket = SupportTicket::visibleTo($user)->with(['contact:id,name', 'assignee:id,name'])->findOrFail($id);
        $page = $ticket->replies()->with('author:id,name')->orderByDesc('id')->paginate(30);

        return response()->json([
            'data' => $this->summary($ticket, $user),
            'replies' => $page->getCollection()->reverse()->values()->map(fn (SupportReply $reply) => [
                'id' => $reply->id,
                'author' => $reply->from_staff && ! $user->isStaff() ? 'Support team' : ($reply->author?->name ?? 'Former user'),
                'from_staff' => $reply->from_staff,
                'message' => $reply->message,
                'created_at' => $reply->created_at->toISOString(),
            ]),
            'meta' => $this->meta($page),
        ]);
    }

    public function reply(Request $request, int $id): JsonResponse
    {
        Gate::authorize('viewAny', SupportTicket::class);
        $input = $request->validate(['message' => ['required', 'string', 'max:10000']]);
        $user = $request->user();

        $reply = DB::transaction(function () use ($user, $id, $input): SupportReply {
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

            return $reply;
        });

        $ticket = SupportTicket::query()->with('contact')->findOrFail($id);
        if ($user->isStaff()) {
            $contact = $ticket->contact;
            if ($contact && $contact->email_notifications && ! $contact->isDisabled() && $contact->hasPortalPermission(PortalPermissions::SUPPORT)) {
                $contact->notify(new TicketAnswered($ticket, $input['message']));
            }
        } else {
            $staff = $ticket->assigned_to ? [$ticket->assigned_to] : CustomerMail::supportManagers()->pluck('id');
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
            'assigned_to' => ['sometimes', 'nullable', 'integer', Rule::exists('users', 'id')
                ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
        ]);
        if ($input === []) {
            throw ValidationException::withMessages(['status' => 'Choose a status or an assignee.']);
        }
        $user = $request->user();
        if (array_key_exists('assigned_to', $input)) {
            Gate::authorize(Permissions::SUPPORT_MANAGE);
        }

        $ticket = DB::transaction(function () use ($user, $id, $input): SupportTicket {
            $ticket = SupportTicket::visibleTo($user)->lockForUpdate()->findOrFail($id);
            Gate::authorize('manage', $ticket);
            $ticket->fill($input)->save();

            return $ticket;
        });

        return response()->json(['data' => $this->summary($ticket->load(['contact:id,name', 'assignee:id,name']), $user)]);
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
            'created_at' => $ticket->created_at->toISOString(),
            'updated_at' => $ticket->updated_at->toISOString(),
        ];
        if ($user->isStaff()) {
            $data['contact'] = $ticket->contact?->name;
            $data['assigned_to'] = $ticket->assigned_to;
            $data['assigned_name'] = $ticket->assignee?->name;
        }

        return $data;
    }

    private function meta(LengthAwarePaginator $page): array
    {
        return ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()];
    }
}
