<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** The customer-facing proposal for an analysis: a private link the customer can accept, decline or comment on. */
class SolarProposal extends Model
{
    public const STATUSES = ['draft', 'sent', 'accepted', 'declined'];

    public const VALID_DAYS = 30;

    protected $guarded = ['id', 'public_token', 'legacy_id'];

    protected $hidden = ['public_token', 'accepted_ip', 'accepted_user_agent'];

    protected static function booted(): void
    {
        static::creating(function (SolarProposal $proposal): void {
            $proposal->public_token ??= bin2hex(random_bytes(24));
        });
    }

    protected function casts(): array
    {
        return ['expires_on' => 'date', 'sent_at' => 'datetime', 'accepted_at' => 'datetime', 'declined_at' => 'datetime'];
    }

    public function analysis(): BelongsTo
    {
        return $this->belongsTo(SolarAnalysis::class, 'solar_analysis_id');
    }

    public function comments(): HasMany
    {
        return $this->hasMany(SolarProposalComment::class)->orderBy('id');
    }

    /** Open: sent (or draft) and not past its date. Only an open proposal can be accepted or declined. */
    public function isOpen(): bool
    {
        return in_array($this->status, ['draft', 'sent'], true) && ($this->expires_on === null || ! $this->expires_on->endOfDay()->isPast());
    }

    public function publicPath(): string
    {
        return '/solar/proposal/'.$this->public_token;
    }
}
