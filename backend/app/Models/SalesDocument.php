<?php

namespace App\Models;

use App\Support\BusinessDay;
use App\Support\HasCrmTrash;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Str;

class SalesDocument extends Model
{
    use HasCrmTrash;

    public const KINDS = ['estimate', 'invoice', 'credit_note'];

    public const STATUSES = ['draft', 'published', 'void'];

    public const RECURRENCES = ['monthly' => 1, 'quarterly' => 3, 'yearly' => 12];

    public const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid', 'overdue'];

    protected function casts(): array
    {
        return [
            'items' => 'array',
            'schedule' => 'array',
            'subtotal_cents' => 'integer',
            'discount_cents' => 'integer',
            'discount_percent_bp' => 'integer',
            'adjustment_cents' => 'integer',
            'tax_basis_points' => 'integer',
            'tax_cents' => 'integer',
            'total_cents' => 'integer',
            'paid_cents' => 'integer',
            'revision' => 'integer',
            'issue_date' => 'immutable_date',
            'due_date' => 'immutable_date',
            'next_recurs_on' => 'immutable_date',
            'recurrence_ends_on' => 'immutable_date',
            'last_emailed_at' => 'datetime',
            'last_reminded_at' => 'datetime',
            'published_at' => 'datetime',
            'voided_at' => 'datetime',
            'answered_at' => 'datetime',
            'reminders_paused' => 'boolean',
        ];
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    /** The contract this invoice or estimate belongs to, if any. Staff only. */
    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function source(): BelongsTo
    {
        return $this->belongsTo(self::class, 'source_document_id');
    }

    /** The invoice created from this estimate, if any. */
    public function convertedInvoice(): HasOne
    {
        return $this->hasOne(self::class, 'source_document_id')->where('kind', 'invoice');
    }

    /** The proposal this estimate or invoice was made from. */
    public function proposal(): BelongsTo
    {
        return $this->belongsTo(Agreement::class, 'proposal_id');
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function saleAgent(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sale_agent_id');
    }

    /** A published estimate the customer can still accept or decline. */
    public function awaitsAnswer(): bool
    {
        return $this->kind === 'estimate' && $this->status === 'published' && $this->answer === null
            && ! $this->isExpired() && ! $this->convertedInvoice()->withTrashed()->exists();
    }

    /** Past the "valid until" date without an answer. */
    public function isExpired(): bool
    {
        return $this->kind === 'estimate' && $this->status === 'published' && $this->answer === null
            && $this->due_date !== null && $this->due_date->lt(BusinessDay::today());
    }

    /** Whether an optional line was left out of the total. */
    public static function leftOut(array $item): bool
    {
        return ($item['optional'] ?? false) && ! ($item['selected'] ?? true);
    }

    /** Where this credit note was used: payments on invoices. */
    public function applications(): HasMany
    {
        return $this->hasMany(SalesPayment::class, 'credit_note_id')->orderByDesc('paid_on')->orderByDesc('id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(SalesPayment::class)->orderByDesc('paid_on')->orderByDesc('id');
    }

    protected static function booted(): void
    {
        // Every document gets the secret for its public customer link, like legacy invoice emails.
        static::creating(function (SalesDocument $document): void {
            $document->public_hash ??= Str::random(32);
            // Numbers follow the kind's numbering settings (prefix, next number, format), like the legacy CRM.
            if (blank($document->getAttributes()['number'] ?? null)) {
                $document->number = DocumentNumberSequence::take($document->kind, $document->issue_date);
            }
        });
    }

    /** Public, sign-in free link for a customer, in the legacy /invoice/{id}/{hash} shape. */
    public function publicPath(): ?string
    {
        return $this->public_hash && $this->kind !== 'credit_note' ? '/'.$this->kind.'/'.$this->id.'/'.$this->public_hash : null;
    }

    public function number(): string
    {
        // Imported documents keep the number customers already know from the legacy CRM.
        if (filled($this->attributes['number'] ?? null)) {
            return $this->attributes['number'];
        }

        return match ($this->kind) {
            'estimate' => 'EST-', 'credit_note' => 'CN-', default => 'INV-'
        }.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT);
    }

    public function balanceCents(): int
    {
        return max(0, $this->total_cents - $this->paid_cents);
    }

    /**
     * The payment schedule with amounts and dates worked out. Payments cover instalments in order.
     * Amounts are shares of the total; the last instalment takes any rounding remainder.
     *
     * @return list<array{label: string, percent_bp: int, due_days: ?int, due_date: ?string, amount_cents: int, paid_cents: int, status: string}>
     */
    public function installments(?CarbonImmutable $today = null): array
    {
        $plan = $this->schedule ?? [];
        if ($plan === []) {
            return [];
        }
        $today ??= BusinessDay::today();
        $plan = array_values($plan);
        $paid = $this->kind === 'invoice' ? $this->paid_cents : 0;
        $rows = [];
        foreach ($plan as $index => $step) {
            $amount = self::installmentAmounts($plan, $this->total_cents)[$index];
            $covered = min($amount, max(0, $paid));
            $paid -= $covered;
            $due = $this->issue_date !== null && isset($step['due_days']) ? $this->issue_date->addDays((int) $step['due_days']) : null;
            $status = $covered >= $amount ? 'paid' : ($due !== null && $due->lt($today) && $this->status === 'published' ? 'overdue' : ($covered > 0 ? 'partial' : 'unpaid'));
            $rows[] = [
                'label' => $step['label'], 'percent_bp' => isset($step['percent_bp']) ? (int) $step['percent_bp'] : null,
                'fixed_cents' => isset($step['amount_cents']) ? (int) $step['amount_cents'] : null, 'due_days' => isset($step['due_days']) ? (int) $step['due_days'] : null,
                'due_date' => $due?->toDateString(), 'amount_cents' => $amount, 'paid_cents' => $covered, 'status' => $status,
            ];
        }

        return $rows;
    }

    /**
     * What each instalment comes to. Fixed amounts (a down payment, say) come off the top, in order;
     * percentages share what is left, and the last percentage step takes the rounding remainder.
     * With no percentage steps, the last step takes whatever the fixed amounts leave.
     *
     * @param  list<array<string, mixed>>  $plan
     * @return list<int>
     */
    public static function installmentAmounts(array $plan, int $total): array
    {
        $amounts = [];
        $left = $total;
        foreach ($plan as $index => $step) {
            if (isset($step['amount_cents'])) {
                $amounts[$index] = min((int) $step['amount_cents'], $left);
                $left -= $amounts[$index];
            }
        }
        $percentSteps = array_keys(array_filter($plan, fn (array $step): bool => ! isset($step['amount_cents'])));
        if ($percentSteps === []) {
            $last = array_key_last($plan);
            $amounts[$last] += $left;
        } else {
            $remainder = $left;
            foreach ($percentSteps as $position => $index) {
                $amounts[$index] = $position === count($percentSteps) - 1 ? $left : intdiv($remainder * (int) $plan[$index]['percent_bp'], 10000);
                $left -= $amounts[$index];
            }
        }
        ksort($amounts);

        return array_values($amounts);
    }

    /** What a published invoice asks for now: unpaid instalments due by today, or the whole balance once it is due. */
    public function dueNowCents(?CarbonImmutable $today = null): int
    {
        if ($this->kind !== 'invoice' || $this->status !== 'published' || $this->balanceCents() === 0) {
            return 0;
        }
        $today ??= BusinessDay::today();
        $steps = $this->installments($today);
        if ($steps === []) {
            return $this->due_date === null || $this->due_date->lte($today) ? $this->balanceCents() : 0;
        }
        $due = 0;
        foreach ($steps as $step) {
            if ($step['due_date'] !== null && $step['due_date'] <= $today->toDateString()) {
                $due += $step['amount_cents'] - $step['paid_cents'];
            }
        }

        return min($due, $this->balanceCents());
    }

    /** Payment state for published invoices; null for estimates, drafts and void documents. */
    public function paymentStatus(?CarbonImmutable $today = null): ?string
    {
        if ($this->kind !== 'invoice' || $this->status !== 'published') {
            return null;
        }
        if ($this->balanceCents() === 0) {
            return 'paid';
        }
        $today ??= BusinessDay::today();
        // With a schedule, an invoice is overdue when an instalment that has come due is not covered yet.
        if ($this->schedule) {
            return in_array('overdue', array_column($this->installments($today), 'status'), true) ? 'overdue' : ($this->paid_cents > 0 ? 'partial' : 'unpaid');
        }
        if ($this->due_date !== null && $this->due_date->lt($today)) {
            return 'overdue';
        }

        return $this->paid_cents > 0 ? 'partial' : 'unpaid';
    }

    /** Published invoices with money still owed. */
    public function scopeReceivable(Builder $query): Builder
    {
        return $query->where('kind', 'invoice')->where('status', 'published')->whereColumn('paid_cents', '<', 'total_cents');
    }

    /** A line's amount: quantity (up to two decimals) times unit price, rounded to the cent. */
    public static function lineCents(array $item): int
    {
        $hundredths = (int) round(((float) $item['quantity']) * 100);

        return intdiv($hundredths * (int) $item['unit_cents'] + 50, 100);
    }

    /**
     * Tax per named rate. Each tax applies to the lines that carry it, after the document discount,
     * which is shared across lines in proportion to their amounts (the legacy "discount before tax").
     *
     * @param  list<array{quantity: int|float, unit_cents: int, taxes?: list<array{name: string, rate_milli: int}>}>  $items
     * @return list<array{name: string, rate_milli: int, cents: int}>
     */
    public static function taxLines(array $items, int $discountCents): array
    {
        $subtotal = 0;
        $groups = [];
        foreach ($items as $item) {
            if (self::leftOut($item)) {
                continue;
            }
            $line = self::lineCents($item);
            $subtotal += $line;
            foreach ($item['taxes'] ?? [] as $tax) {
                $key = $tax['name'].'|'.$tax['rate_milli'];
                $groups[$key] ??= ['name' => $tax['name'], 'rate_milli' => (int) $tax['rate_milli'], 'base' => 0];
                $groups[$key]['base'] += $line;
            }
        }
        $share = $subtotal > 0 ? ($subtotal - min($discountCents, $subtotal)) / $subtotal : 0;

        return array_values(array_map(fn (array $group): array => [
            'name' => $group['name'], 'rate_milli' => $group['rate_milli'],
            'cents' => (int) round($group['base'] * $share * $group['rate_milli'] / 100000),
        ], $groups));
    }

    public static function hasLineTaxes(array $items): bool
    {
        foreach ($items as $item) {
            if (! empty($item['taxes']) && ! self::leftOut($item)) {
                return true;
            }
        }

        return false;
    }

    /** A share of an amount in basis points (1000 = 10%), rounded half up to the cent. */
    public static function percentOf(int $cents, int $basisPoints): int
    {
        return intdiv($cents * $basisPoints + 5000, 10000);
    }

    /**
     * Server-side totals. Lines with their own taxes use those; otherwise the single document tax rate
     * (basis points) applies to the discounted subtotal.
     *
     * @param  list<array{quantity: int|float, unit_cents: int, taxes?: list<array{name: string, rate_milli: int}>}>  $items
     * @return array{subtotal_cents: int, discount_cents: int, tax_cents: int, total_cents: int}
     */
    public static function totals(array $items, int $discountCents, int $taxBasisPoints, int $adjustmentCents = 0): array
    {
        $subtotal = 0;
        foreach ($items as $item) {
            $subtotal += self::leftOut($item) ? 0 : self::lineCents($item);
        }
        $discount = min($discountCents, $subtotal);
        $taxable = $subtotal - $discount;
        $tax = self::hasLineTaxes($items)
            ? array_sum(array_column(self::taxLines($items, $discount), 'cents'))
            : intdiv($taxable * $taxBasisPoints + 5000, 10000);

        return ['subtotal_cents' => $subtotal, 'discount_cents' => $discount, 'tax_cents' => $tax, 'adjustment_cents' => $adjustmentCents, 'total_cents' => $taxable + $tax + $adjustmentCents];
    }

    /** @return list<array{name: string, rate_milli: int, cents: int}> */
    public function taxBreakdown(): array
    {
        return self::taxRows($this->items ?? [], $this->discount_cents, $this->tax_basis_points, $this->tax_cents);
    }

    /**
     * Tax rows to show under the subtotal: one per named rate, or the single document rate.
     *
     * @return list<array{name: string, rate_milli: int, cents: int}>
     */
    public static function taxRows(array $items, int $discountCents, int $taxBasisPoints, int $taxCents): array
    {
        if (self::hasLineTaxes($items)) {
            $lines = self::taxLines($items, $discountCents);
            // Imported documents keep the legacy tax total exactly; put any rounding difference on the last row.
            $gap = $taxCents - array_sum(array_column($lines, 'cents'));
            if ($gap !== 0 && $lines !== []) {
                $lines[count($lines) - 1]['cents'] += $gap;
            }

            return $lines;
        }

        return $taxCents > 0 || $taxBasisPoints > 0 ? [['name' => 'Tax', 'rate_milli' => $taxBasisPoints * 10, 'cents' => $taxCents]] : [];
    }

    public function advanceRecurrence(CarbonImmutable $from): ?CarbonImmutable
    {
        $months = self::RECURRENCES[$this->recurrence] ?? null;
        if ($months === null) {
            return null;
        }
        $next = $from->addMonthsNoOverflow($months);

        return $this->recurrence_ends_on !== null && $next->gt($this->recurrence_ends_on) ? null : $next;
    }

    /**
     * Copy a document's lines and terms into a new draft. Used for estimate conversion, recurring invoices and copies
     * made by hand, which stand on their own (not linked).
     */
    public function copyAsDraft(string $kind, int $actorId, CarbonImmutable $issued, bool $linked = true): self
    {
        $terms = $this->issue_date !== null && $this->due_date !== null ? (int) $this->issue_date->diffInDays($this->due_date) : null;
        $copy = new self;
        $copy->forceFill([
            'customer_account_id' => $this->customer_account_id,
            'source_document_id' => $linked ? $this->id : null,
            'created_by' => $actorId,
            'kind' => $kind,
            'status' => 'draft',
            'title' => $this->title,
            'notes' => $this->notes,
            // Invoices have terms of their own; without them the estimate's carry over.
            'terms' => $kind === $this->kind ? $this->terms : (DocumentNumberSequence::query()->whereKey($kind)->value('default_terms') ?? $this->terms),
            'project_id' => $this->project_id,
            'agreement_id' => $this->agreement_id,
            'sale_agent_id' => $this->sale_agent_id,
            'reference' => $this->reference,
            'billing_address' => $this->billing_address,
            'shipping_address' => $this->shipping_address,
            'admin_note' => $this->admin_note,
            'items' => $this->items,
            'schedule' => $this->schedule,
            'subtotal_cents' => $this->subtotal_cents,
            'discount_cents' => $this->discount_cents,
            'discount_percent_bp' => $this->discount_percent_bp,
            'tax_basis_points' => $this->tax_basis_points,
            'tax_cents' => $this->tax_cents,
            'adjustment_cents' => $this->adjustment_cents,
            'total_cents' => $this->total_cents,
            'issue_date' => $issued,
            'due_date' => $terms === null ? null : $issued->addDays($terms),
            'revision' => 1,
        ])->save();

        return $copy;
    }
}
