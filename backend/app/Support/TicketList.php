<?php

namespace App\Support;

use App\Enums\SupportTicketStatus;
use App\Models\RecordTag;
use App\Models\SupportDepartment;
use App\Models\SupportReply;
use App\Models\SupportService;
use App\Models\SupportTicket;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/** The filters and sorting of the Support tickets page, shared by the list, its counters and the CSV file. */
final class TicketList
{
    /** "active" is everything that isn't closed. */
    public const STATES = ['active', 'mine', 'unassigned', 'merged'];

    public const SORTS = ['number', 'subject', 'department', 'service', 'contact', 'status', 'priority', 'last_reply', 'created_at'];

    /** Customers use the first four; the rest only does something for staff. @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'status' => ['nullable', Rule::enum(SupportTicketStatus::class)],
            'priority' => ['nullable', Rule::in(SupportTicket::PRIORITIES)],
            'department' => ['nullable', 'integer', 'min:1'],
            'q' => ['nullable', 'string', 'max:100'],
            'state' => ['nullable', Rule::in(self::STATES)],
            'service' => ['nullable', 'integer', 'min:1'],
            'member' => ['nullable', 'integer', 'min:1'],
            'project' => ['nullable', 'integer', 'min:1'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'tag' => ['nullable', 'string', 'max:40'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<SupportTicket>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input, User $viewer): void
    {
        $columns = ['status' => 'status', 'priority' => 'priority', 'department' => 'support_department_id'];
        if ($viewer->isStaff()) {
            $columns += ['service' => 'support_service_id', 'project' => 'project_id', 'customer' => 'customer_account_id'];
        }
        foreach ($columns as $name => $column) {
            if (filled($input[$name] ?? null)) {
                $query->where("support_tickets.{$column}", $input[$name]);
            }
        }
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $number = preg_match('/\A#?(\d{1,15})\z/', trim($input['q']), $found) ? (int) $found[1] : null;
            $query->where(fn (Builder $any) => $any->whereLike('support_tickets.subject', $match)
                ->when($number !== null, fn (Builder $byNumber) => $byNumber->orWhere('support_tickets.id', $number))
                ->when($viewer->isStaff(), fn (Builder $guest) => $guest->orWhereLike('guest_name', $match)->orWhereLike('guest_email', $match)
                    ->orWhereHas('customerAccount', fn (Builder $customer) => $customer->whereLike('name', $match)))
                ->orWhereHas('contact', fn (Builder $contact) => $contact->where(fn (Builder $person) => $person->whereLike('name', $match)->orWhereLike('email', $match))));
        }
        if (! $viewer->isStaff()) {
            return;
        }
        if (isset($input['member'])) {
            $query->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($input['member']));
        }
        if (isset($input['from'])) {
            $query->where('support_tickets.created_at', '>=', BusinessDay::startOf($input['from']));
        }
        if (isset($input['to'])) {
            $query->where('support_tickets.created_at', '<', BusinessDay::startOf(CarbonImmutable::parse($input['to'])->addDay()->toDateString()));
        }
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state'], $viewer);
        }
        RecordTag::filter($query, $viewer, $input['tag'] ?? null, 'ticket');
    }

    /** @param Builder<SupportTicket> $query */
    public static function state(Builder $query, string $state, User $viewer): void
    {
        if (in_array($state, ['active', 'unassigned'], true)) {
            $query->where('support_tickets.status', '!=', SupportTicketStatus::Closed);
        }
        match ($state) {
            'active' => null,
            'mine' => $query->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($viewer->id)),
            'unassigned' => $query->whereDoesntHave('assignees'),
            'merged' => $query->whereNotNull('support_tickets.merged_into_id'),
        };
    }

    /**
     * @param  Builder<SupportTicket>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $sort = $input['sort'] ?? null;
        $direction = $input['direction'] ?? 'desc';
        $ranks = fn (string $column, array $order): string => "case support_tickets.{$column} ".implode(' ', array_map(fn (string $value, int $rank): string => "when '{$value}' then {$rank}", $order, array_keys($order))).' else 99 end';
        match ($sort) {
            // The ones that changed last come first.
            null => $query->orderByDesc('support_tickets.updated_at'),
            'number' => null,
            'department' => $query->orderBy(SupportDepartment::query()->select('name')->whereColumn('support_departments.id', 'support_tickets.support_department_id'), $direction),
            'service' => $query->orderBy(SupportService::query()->select('name')->whereColumn('support_services.id', 'support_tickets.support_service_id'), $direction),
            'contact' => $query->orderBy(User::query()->select('name')->whereColumn('users.id', 'support_tickets.contact_id'), $direction),
            'status' => $query->orderByRaw($ranks('status', array_column(SupportTicketStatus::cases(), 'value')).' '.$direction),
            'priority' => $query->orderByRaw($ranks('priority', SupportTicket::PRIORITIES).' '.$direction),
            'last_reply' => $query->orderBy(SupportReply::query()->selectRaw('max(created_at)')->whereColumn('support_replies.support_ticket_id', 'support_tickets.id'), $direction),
            default => $query->orderBy("support_tickets.{$sort}", $direction),
        };
        $query->orderBy('support_tickets.id', $sort === 'number' ? $direction : 'desc');
    }
}
