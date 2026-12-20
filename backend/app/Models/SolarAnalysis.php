<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A solar sizing for one address: system size, production, price, a twelve-month bill comparison and
 * 25-year savings. Made by staff or by the public calculator. public_token opens the customer's report.
 */
class SolarAnalysis extends Model
{
    public const STATUSES = ['draft', 'lead_created'];

    protected $guarded = ['id', 'public_token', 'legacy_id'];

    protected $hidden = ['public_token'];

    protected static function booted(): void
    {
        static::creating(function (SolarAnalysis $analysis): void {
            $analysis->public_token ??= bin2hex(random_bytes(24));
        });
    }

    protected function casts(): array
    {
        return [
            'latitude' => 'float', 'longitude' => 'float',
            'annual_consumption_kwh' => 'float', 'panel_watts' => 'float', 'system_kw' => 'float', 'annual_production_kwh' => 'float',
            'offset_pct' => 'float', 'payback_years' => 'float',
            'average_monthly_bill_cents' => 'integer', 'panel_count' => 'integer', 'price_cents' => 'integer',
            'year1_savings_cents' => 'integer', 'lifetime_savings_cents' => 'integer',
            'monthly' => 'array', 'finance' => 'array', 'environment' => 'array', 'assumptions' => 'array',
        ];
    }

    public function name(): string
    {
        return trim($this->first_name.' '.$this->last_name);
    }

    public function fullAddress(): string
    {
        return implode(', ', array_filter([$this->address, $this->city, trim($this->state.' '.$this->zip)]));
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function utility(): BelongsTo
    {
        return $this->belongsTo(SolarUtility::class);
    }

    public function panel(): BelongsTo
    {
        return $this->belongsTo(SolarEquipment::class, 'panel_equipment_id');
    }

    public function inverter(): BelongsTo
    {
        return $this->belongsTo(SolarEquipment::class, 'inverter_equipment_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function proposals(): HasMany
    {
        return $this->hasMany(SolarProposal::class);
    }

    public function contracts(): HasMany
    {
        return $this->hasMany(Agreement::class);
    }
}
