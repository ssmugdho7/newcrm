<?php

namespace App\Support;

use App\Models\Agreement;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/**
 * The filters of the Proposals page, shared by the list, its counters, its board and its CSV file. A proposal is in
 * one state at a time, as in the legacy CRM: a sent one can be marked as open or revised while it is talked about.
 */
final class ProposalList
{
    /** The columns of the board, in the legacy order. */
    public const BOARD = ['draft', 'sent', 'open', 'revised', 'declined', 'accepted'];

    /** "expired" are the sent ones past their date, whatever their stage; "waiting" are all that can still be signed. */
    public const STATES = [...self::BOARD, 'expired', 'waiting', 'void', 'hidden'];

    public const SORTS = ['number', 'title', 'value', 'proposal_date', 'valid_until', 'created_at'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:100'],
            'tag' => ['nullable', 'string', 'max:40'],
            'state' => ['nullable', Rule::in(self::STATES)],
            // 0 finds the ones nobody is assigned to.
            'assigned' => ['nullable', 'integer', 'min:0'],
            'year' => ['nullable', 'integer', 'between:1990,2100'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'value_min' => ['nullable', 'integer', 'min:0'],
            'value_max' => ['nullable', 'integer', 'min:0'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'lead' => ['nullable', 'integer', 'min:1'],
            'project' => ['nullable', 'integer', 'min:1'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<Agreement>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input): void
    {
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state']);
        }
        if (isset($input['assigned'])) {
            (int) $input['assigned'] === 0 ? $query->whereNull('assigned_to') : $query->where('assigned_to', $input['assigned']);
        }
        if (isset($input['year'])) {
            $query->whereBetween('proposal_date', [$input['year'].'-01-01', $input['year'].'-12-31']);
        }
        foreach (['date_from' => ['proposal_date', '>='], 'date_to' => ['proposal_date', '<='], 'value_min' => ['value_cents', '>='], 'value_max' => ['value_cents', '<='],
            'customer' => ['customer_account_id', '='], 'lead' => ['lead_id', '='], 'project' => ['project_id', '=']] as $name => [$column, $compare]) {
            if (isset($input[$name])) {
                $query->where($column, $compare, $input[$name]);
            }
        }
    }

    /** @param Builder<Agreement> $query */
    public static function sort(Builder $query, array $input): void
    {
        $sort = $input['sort'] ?? 'number';
        $column = ['number' => 'id', 'value' => 'value_cents'][$sort] ?? $sort;
        if (in_array($column, ['proposal_date', 'valid_until'], true)) {
            $query->orderByRaw($column.' is null');
        }
        $query->orderBy($column, $input['direction'] ?? 'desc');
        if ($column !== 'id') {
            $query->orderBy('id', 'desc');
        }
    }

    /** @param Builder<Agreement> $query */
    public static function state(Builder $query, string $state): void
    {
        $today = BusinessDay::today()->toDateString();
        match ($state) {
            'draft', 'declined', 'accepted', 'void' => $query->where('status', $state),
            'sent' => $query->where('status', 'sent')->whereNull('stage'),
            'open', 'revised' => $query->where('status', 'sent')->where('stage', $state),
            'expired' => $query->where('status', 'sent')->where('valid_until', '<', $today),
            'waiting' => $query->where('status', 'sent')->where('hidden_from_customer', false)->where(fn (Builder $any) => $any->whereNull('valid_until')->orWhere('valid_until', '>=', $today)),
            'hidden' => $query->where('hidden_from_customer', true),
        };
    }

    /** The one state a proposal is in, as on the board. */
    public static function stateOf(Agreement $proposal): string
    {
        return $proposal->status === 'sent' ? ($proposal->stage ?? 'sent') : $proposal->status;
    }
}
