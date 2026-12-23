<?php

namespace App\Models;

use App\Support\BusinessDay;
use App\Support\HasCrmTrash;
use App\Support\PortalPermissions;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Str;

/** A contract or a proposal. Customers open it by link or in the portal and accept it with a signature. */
class Agreement extends Model
{
    use HasCrmTrash;

    public const KINDS = ['contract', 'proposal'];

    public const STATUSES = ['draft', 'sent', 'accepted', 'declined', 'void'];

    /** Where a sent proposal stands before the customer answers. */
    public const STAGES = ['open', 'revised'];

    /** The contact right that shows each kind in the portal. */
    public const RIGHTS = ['contract' => PortalPermissions::CONTRACTS, 'proposal' => PortalPermissions::PROPOSALS];

    protected $attributes = ['subtotal_cents' => 0, 'discount_cents' => 0, 'tax_basis_points' => 0, 'tax_cents' => 0, 'adjustment_cents' => 0, 'allow_comments' => true];

    protected $hidden = ['signature', 'initials_image', 'public_hash'];

    protected static function booted(): void
    {
        static::creating(function (Agreement $agreement): void {
            $agreement->public_hash ??= Str::random(32);
        });
    }

    protected function casts(): array
    {
        return [
            'value_cents' => 'integer',
            'revision' => 'integer',
            'starts_on' => 'immutable_date',
            'ends_on' => 'immutable_date',
            'valid_until' => 'immutable_date',
            'sent_at' => 'datetime',
            'accepted_at' => 'datetime',
            'declined_at' => 'datetime',
            'voided_at' => 'datetime',
            'last_emailed_at' => 'datetime',
            'hidden_from_customer' => 'boolean',
            'marked_signed_at' => 'datetime',
            'expiry_alerted_at' => 'datetime',
            'items' => 'array',
            'subtotal_cents' => 'integer',
            'discount_cents' => 'integer',
            'discount_percent_bp' => 'integer',
            'tax_basis_points' => 'integer',
            'tax_cents' => 'integer',
            'adjustment_cents' => 'integer',
            'proposal_date' => 'immutable_date',
            'allow_comments' => 'boolean',
        ];
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    public function contractType(): BelongsTo
    {
        return $this->belongsTo(ContractType::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function renewals(): HasMany
    {
        return $this->hasMany(AgreementRenewal::class);
    }

    public function comments(): HasMany
    {
        return $this->hasMany(AgreementComment::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** The person a proposal is assigned to. */
    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    /** The estimate or invoice made from this proposal. */
    public function salesDocument(): HasOne
    {
        return $this->hasOne(SalesDocument::class, 'proposal_id');
    }

    /** @return list<array{name: string, rate_milli: int, cents: int}> */
    public function taxBreakdown(): array
    {
        return SalesDocument::taxRows($this->items ?? [], (int) $this->discount_cents, (int) $this->tax_basis_points, (int) $this->tax_cents);
    }

    /** Items the text doesn't show itself, through {proposal_items}, go under it. */
    public function showsItemsBelow(): bool
    {
        return ! empty($this->items) && ! str_contains(strtolower($this->sourceContent()), '{proposal_items}');
    }

    public function markedSignedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'marked_signed_by');
    }

    public function number(): string
    {
        return $this->number ?: strtoupper($this->kind === 'contract' ? 'CON-' : 'PRO-').str_pad((string) $this->id, 6, '0', STR_PAD_LEFT);
    }

    /** Same shape as the legacy CRM's links: /contract/{id}/{hash} and /proposal/{id}/{hash}. */
    public function publicPath(): string
    {
        return '/'.$this->kind.'/'.$this->id.'/'.$this->public_hash;
    }

    public function isExpired(): bool
    {
        return BusinessDay::hasPassed($this->valid_until);
    }

    /**
     * What a customer may open: sent or answered, and not hidden from them.
     *
     * @param  Builder<Agreement>  $query
     */
    #[Scope]
    protected function forCustomers(Builder $query): void
    {
        $query->where('status', '!=', 'draft')->where('hidden_from_customer', false);
    }

    /** The text to edit: as written, with its fields, even after a sent copy was filled in. */
    public function sourceContent(): string
    {
        return (string) ($this->source_content ?? $this->content);
    }

    /** Changes when anything the customer reads changes, so nobody signs text they haven't seen. */
    public function version(): string
    {
        return substr(hash('sha256', implode('|', [$this->title, $this->value_cents, $this->starts_on?->toDateString(), $this->ends_on?->toDateString(), $this->valid_until?->toDateString(), $this->content,
            ...(empty($this->items) ? [] : [json_encode($this->items), $this->discount_cents, $this->tax_cents, $this->adjustment_cents])])), 0, 16);
    }

    /** Staff may change it until the customer has answered. */
    public function isEditable(): bool
    {
        return in_array($this->status, ['draft', 'sent'], true);
    }

    /** Only a sent agreement that hasn't expired can be accepted or declined. */
    public function awaitsAnswer(): bool
    {
        return $this->status === 'sent' && ! $this->hidden_from_customer && ! $this->isExpired();
    }
}
