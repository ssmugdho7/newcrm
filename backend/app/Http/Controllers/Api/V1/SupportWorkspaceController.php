<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\SupportTicketStatus;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\RecordNote;
use App\Models\RecordTag;
use App\Models\Reminder;
use App\Models\SupportAttachment;
use App\Models\SupportReply;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\User;
use App\Support\Assignees;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\Permissions;
use App\Support\TicketList;
use Carbon\CarbonInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** The staff's Support tickets page around the tickets themselves, as in the legacy CRM: counters, the CSV file, changing many at once and merging. */
class SupportWorkspaceController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    private const CHANGES = ['status', 'priority', 'support_department_id', 'support_service_id', 'tags', 'assignee_ids'];

    public function summary(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $used = SupportTicket::query()->visibleTo($user)->toBase()->selectRaw('status, count(*) as tickets')->groupBy('status')->pluck('tickets', 'status');
        $count = function (string $state) use ($user): int {
            $query = SupportTicket::query()->visibleTo($user);
            TicketList::state($query, $state, $user);

            return $query->count();
        };

        return response()->json(['data' => [
            'total' => (int) $used->sum(),
            'statuses' => collect(SupportTicketStatus::cases())->mapWithKeys(fn (SupportTicketStatus $status): array => [$status->value => (int) ($used[$status->value] ?? 0)]),
            'states' => collect(TicketList::STATES)->mapWithKeys(fn (string $state): array => [$state => $count($state)]),
        ]]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        $user = $this->staff($request);
        $input = $request->validate(TicketList::rules() + ['ids' => ['sometimes', 'array', 'list', 'max:500'], 'ids.*' => ['integer']]);
        $query = SupportTicketController::forList(SupportTicket::query()->visibleTo($user));
        TicketList::apply($query, $input, $user);
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        TicketList::sort($query, $input);
        $rows = $query->limit(self::EXPORT_LIMIT)->get();
        $tags = RecordTag::namesFor('ticket', $rows->modelKeys());
        $time = fn (?CarbonInterface $at): ?string => $at?->copy()->setTimezone(BusinessDay::ZONE)->format('Y-m-d H:i');
        $lines = [['#', 'Subject', 'Tags', 'Department', 'Service', 'Contact', 'Email', 'Customer', 'Project', 'Status', 'Priority', 'Assigned to', 'Last reply', 'Created']];
        foreach ($rows as $row) {
            $lines[] = [$row->id, $row->subject, implode(', ', $tags[$row->id] ?? []), $row->department?->name, $row->service?->name, $row->personName(), $row->contact?->email ?? $row->guest_email,
                $row->customerAccount?->name, $row->project?->name, $row->status->label(), ucfirst($row->priority ?? 'normal'), $row->assignees->pluck('name')->implode(', '),
                $time(SupportTicketController::lastReply($row)), $time($row->created_at)];
        }

        return CsvFile::download('tickets', $lines);
    }

    /** Changes many tickets at once. One this person can't change, or a merged one that would reopen, stays as it is and is counted. */
    public function bulk(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'ids' => ['required', 'array', 'list', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
            'delete' => ['sometimes', 'boolean'],
            'confirmation' => ['required_if_accepted:delete', Rule::in(['DELETE'])],
            'status' => ['sometimes', 'required', Rule::enum(SupportTicketStatus::class)],
            'priority' => ['sometimes', 'required', Rule::in(SupportTicket::PRIORITIES)],
            'support_department_id' => ['sometimes', 'required', 'integer', Rule::exists('support_departments', 'id')],
            'support_service_id' => ['sometimes', 'required', 'integer', Rule::exists('support_services', 'id')],
            // Added to the ones the ticket has.
            'tags' => ['sometimes', 'array', 'list', 'max:20'],
            'tags.*' => ['string', 'max:40'],
            // Takes the place of whoever is on it.
            ...Assignees::rules(),
        ]);
        $deleting = (bool) ($input['delete'] ?? false);
        if (! $deleting && array_intersect(self::CHANGES, array_keys($input)) === []) {
            throw ValidationException::withMessages(['ids' => 'Choose what to change.']);
        }
        if ($deleting || isset($input['support_department_id']) || ! empty($input['assignee_ids'])) {
            Gate::authorize(Permissions::SUPPORT_MANAGE);
        }
        $ids = SupportTicket::query()->visibleTo($user)->whereKey($input['ids'])->orderBy('id')->pluck('id');
        $changed = $ids->filter(fn (int $id): bool => DB::transaction(function () use ($id, $input, $user, $deleting): bool {
            $ticket = SupportTicket::query()->lockForUpdate()->findOrFail($id);
            if ($deleting) {
                $ticket->moveToTrash($user);

                return true;
            }
            if (! $user->can('manage', $ticket) || ($ticket->merged_into_id !== null && ($input['status'] ?? 'closed') !== SupportTicketStatus::Closed->value)) {
                return false;
            }
            $ticket->update(array_intersect_key($input, array_flip(['status', 'priority', 'support_department_id', 'support_service_id'])));
            if (! empty($input['tags'])) {
                RecordTag::replace('ticket', $id, array_slice(RecordTag::clean([...RecordTag::of('ticket', $id), ...$input['tags']]), 0, RecordTag::MAX));
            }
            if (! empty($input['assignee_ids'])) {
                CrmNotification::send($ticket->assignTo(Assignees::from($input) ?? []), $user, 'ticket.assigned', "{$user->name} assigned you {$ticket->subject}", null, "/admin/support/{$id}");
            }

            return true;
        }))->count();

        return response()->json(['data' => ['changed' => $changed, 'kept' => $ids->count() - $changed]]);
    }

    /**
     * Moves the messages, files, notes, reminders and tasks of tickets into one of them and closes the rest. Only tickets from the
     * same person: whoever opened the main ticket reads everything that ends up in it.
     */
    public function merge(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'ids' => ['required', 'array', 'list', 'min:2', 'max:50'],
            'ids.*' => ['integer', 'distinct'],
            'into' => ['required', 'integer', 'in_array:ids.*'],
            'status' => ['sometimes', Rule::enum(SupportTicketStatus::class)],
        ]);
        DB::transaction(function () use ($user, $input): void {
            $tickets = SupportTicket::query()->visibleTo($user)->whereKey($input['ids'])->orderBy('id')->lockForUpdate()->get();
            abort_unless($tickets->count() === count($input['ids']), 404);
            $tickets->each(fn (SupportTicket $ticket) => Gate::authorize('manage', $ticket));
            abort_if($tickets->contains(fn (SupportTicket $ticket): bool => $ticket->merged_into_id !== null), 409, 'One of these tickets was merged before. Choose the main ticket instead.');
            $person = fn (SupportTicket $ticket): string => $ticket->contact_id !== null ? "c{$ticket->contact_id}" : "g{$ticket->guest_email}";
            abort_if($tickets->map($person)->unique()->count() > 1, 409, 'Only tickets from the same contact can be merged, because they read everything in the main ticket.');
            $main = $tickets->firstWhere('id', $input['into']);
            $rest = $tickets->where('id', '!=', $main->id);
            $ids = $rest->pluck('id')->all();
            foreach ([SupportReply::query(), SupportAttachment::query(), Task::withTrashed()] as $query) {
                $query->whereIn('support_ticket_id', $ids)->toBase()->update(['support_ticket_id' => $main->id]);
            }
            foreach ([RecordNote::withTrashed(), Reminder::query()] as $query) {
                $query->where('subject_type', 'ticket')->whereIn('subject_id', $ids)->toBase()->update(['subject_id' => $main->id]);
            }
            SupportTicket::withTrashed()->whereIn('merged_into_id', $ids)->toBase()->update(['merged_into_id' => $main->id]);
            RecordTag::replace('ticket', $main->id, array_slice(RecordTag::clean([...RecordTag::of('ticket', $main->id), ...$rest->flatMap(fn (SupportTicket $ticket): array => RecordTag::of('ticket', $ticket->id))]), 0, RecordTag::MAX));
            $rest->each(fn (SupportTicket $ticket) => $ticket->forceFill(['merged_into_id' => $main->id, 'status' => SupportTicketStatus::Closed])->save());
            $main->forceFill([
                'cc' => $tickets->flatMap(fn (SupportTicket $ticket): array => $ticket->cc ?? [])->unique()->take(10)->values()->all() ?: null,
                'status' => $input['status'] ?? $main->status,
            ])->save();
            $main->touch();
        }, 3);

        return response()->json(['data' => ['id' => (int) $input['into'], 'merged' => count($input['ids']) - 1]]);
    }

    private function staff(Request $request): User
    {
        abort_unless($request->user()->isStaff(), 403);

        return $request->user();
    }
}
