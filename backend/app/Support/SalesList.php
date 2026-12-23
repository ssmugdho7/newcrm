<?php

namespace App\Support;

use App\Models\SalesDocument;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/**
 * The filters of the estimate, invoice and credit note lists, shared by the pages, their CSV files and their
 * counters. The states follow the legacy statuses: an estimate waits for an answer until its date has passed.
 */
final class SalesList
{
    /** Kind => the states shown as counters on its page. */
    public const STATES = [
        'estimate' => ['draft', 'sent', 'expired', 'declined', 'accepted'],
        'invoice' => ['unpaid', 'overdue', 'partial', 'paid', 'draft'],
        'credit_note' => ['open', 'used', 'void', 'draft'],
    ];

    private const ALL = ['draft', 'sent', 'expired', 'declined', 'accepted', 'unpaid', 'overdue', 'partial', 'paid', 'open', 'used', 'void', 'invoiced', 'not_invoiced', 'recurring', 'unpaid_any'];

    public const SORTS = ['number', 'title', 'total', 'tax', 'balance', 'issue_date', 'due_date', 'reference'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'state' => ['nullable', Rule::in(self::ALL)],
            'project' => ['nullable', 'integer', 'min:1'],
            'agent' => ['nullable', 'integer', 'min:1'],
            'year' => ['nullable', 'integer', 'between:1990,2100'],
            'issued_from' => ['nullable', 'date_format:Y-m-d'],
            'issued_to' => ['nullable', 'date_format:Y-m-d'],
            'due_from' => ['nullable', 'date_format:Y-m-d'],
            'due_to' => ['nullable', 'date_format:Y-m-d'],
            'value_min' => ['nullable', 'integer', 'min:0'],
            'value_max' => ['nullable', 'integer', 'min:0'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<SalesDocument>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input): void
    {
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state']);
        }
        if (isset($input['year'])) {
            $query->whereBetween('issue_date', [$input['year'].'-01-01', $input['year'].'-12-31']);
        }
        foreach (['project' => ['project_id', '='], 'agent' => ['sale_agent_id', '='], 'issued_from' => ['issue_date', '>='], 'issued_to' => ['issue_date', '<='],
            'due_from' => ['due_date', '>='], 'due_to' => ['due_date', '<='], 'value_min' => ['total_cents', '>='], 'value_max' => ['total_cents', '<=']] as $name => [$column, $compare]) {
            if (isset($input[$name])) {
                $query->where($column, $compare, $input[$name]);
            }
        }
    }

    /**
     * @param  Builder<SalesDocument>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $direction = ($input['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        match ($input['sort'] ?? null) {
            'title', 'reference' => $query->orderBy($input['sort'], $direction),
            'total' => $query->orderBy('total_cents', $direction),
            'tax' => $query->orderBy('tax_cents', $direction),
            'balance' => $query->orderByRaw('(total_cents - paid_cents) '.$direction),
            // Documents without the date go last either way.
            'issue_date', 'due_date' => $query->orderByRaw($input['sort'].' is null')->orderBy($input['sort'], $direction),
            'number' => $query->orderBy('id', $direction),
            default => null,
        };
        $query->orderBy('id', 'desc');
    }

    /** @param Builder<SalesDocument> $query */
    public static function state(Builder $query, string $state): void
    {
        $today = BusinessDay::date();
        $late = fn (Builder $scope) => $scope->where('due_date', '<', $today);
        $notLate = fn (Builder $scope) => $scope->where(fn (Builder $any) => $any->whereNull('due_date')->orWhere('due_date', '>=', $today));
        $waiting = fn (Builder $scope) => $scope->where('kind', 'estimate')->where('status', 'published')->whereNull('answer')->whereDoesntHave('convertedInvoice');
        match ($state) {
            'draft' => $query->where('status', 'draft'),
            'void' => $query->where('status', 'void'),
            'sent' => $notLate($waiting($query)),
            'expired' => $late($waiting($query)),
            // An estimate that became an invoice was accepted, whoever said so.
            'accepted' => $query->where('kind', 'estimate')->where('status', 'published')->where(fn (Builder $any) => $any->where('answer', 'accepted')->orWhere(fn (Builder $made) => $made->whereNull('answer')->whereHas('convertedInvoice'))),
            'declined' => $query->where('kind', 'estimate')->where('status', 'published')->where('answer', 'declined'),
            'invoiced' => $query->where('kind', 'estimate')->whereHas('convertedInvoice'),
            'not_invoiced' => $query->where('kind', 'estimate')->whereDoesntHave('convertedInvoice'),
            'unpaid_any' => $query->receivable(),
            'overdue' => $late($query->receivable()),
            'unpaid' => $notLate($query->receivable())->where('paid_cents', 0),
            'partial' => $notLate($query->receivable())->where('paid_cents', '>', 0),
            'paid' => $query->where('kind', 'invoice')->where('status', 'published')->whereColumn('paid_cents', '>=', 'total_cents'),
            'open' => $query->where('kind', 'credit_note')->where('status', 'published')->whereColumn('paid_cents', '<', 'total_cents'),
            'used' => $query->where('kind', 'credit_note')->where('status', 'published')->whereColumn('paid_cents', '>=', 'total_cents'),
            'recurring' => $query->whereNotNull('recurrence'),
        };
    }
}
