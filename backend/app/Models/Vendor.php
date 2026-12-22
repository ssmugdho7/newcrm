<?php

namespace App\Models;

use App\Support\BusinessDay;
use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A subcontractor or supplier. */
class Vendor extends Model
{
    use HasCrmTrash;

    public const TYPES = ['subcontractor', 'supplier'];

    protected $hidden = ['portal_hash'];

    public const APPLICATION_STATUSES = ['pending', 'approved', 'rejected'];

    protected function casts(): array
    {
        return ['insurance_expires_on' => 'immutable_date', 'active' => 'boolean', 'applied_at' => 'immutable_datetime', 'reviewed_at' => 'immutable_datetime', 'portal_emailed_at' => 'immutable_datetime'];
    }

    public function purchaseOrders(): HasMany
    {
        return $this->hasMany(PurchaseOrder::class);
    }

    public function files(): HasMany
    {
        return $this->hasMany(VendorFile::class)->latest('id');
    }

    /** Insurance on file that has lapsed or lapses within 30 days. */
    public function insuranceWarning(): ?string
    {
        if ($this->insurance_expires_on === null) {
            return $this->type === 'subcontractor' ? 'missing' : null;
        }
        if ($this->insurance_expires_on->lt(BusinessDay::today())) {
            return 'expired';
        }

        return $this->insurance_expires_on->lte(now()->addDays(30)) ? 'expiring' : null;
    }

    public function portalPath(): ?string
    {
        return $this->portal_hash !== null ? "/vendor-portal/{$this->id}/{$this->portal_hash}" : null;
    }
}
