<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A contract with a subcontractor. Draft → sent (the subcontractor gets a private link) →
 * signed or declined; cancelled withdraws it. The company countersigns separately.
 */
class VendorContract extends Model
{
    public const STATUSES = ['draft', 'sent', 'signed', 'declined', 'cancelled'];

    protected $hidden = ['public_hash', 'vendor_signature', 'company_signature', 'vendor_signer_ip'];

    protected function casts(): array
    {
        return [
            'starts_on' => 'immutable_date', 'ends_on' => 'immutable_date', 'sent_at' => 'immutable_datetime', 'last_emailed_at' => 'immutable_datetime',
            'vendor_signed_at' => 'immutable_datetime', 'declined_at' => 'immutable_datetime', 'company_signed_at' => 'immutable_datetime',
            'value_cents' => 'integer', 'revision' => 'integer',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function companySigner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'company_signed_by');
    }

    public function number(): string
    {
        return 'SC-'.str_pad((string) $this->id, 4, '0', STR_PAD_LEFT);
    }

    public function publicPath(): string
    {
        return "/subcontract/{$this->id}/{$this->public_hash}";
    }

    public function awaitsVendor(): bool
    {
        return $this->status === 'sent' && $this->public_hash !== null;
    }
}
