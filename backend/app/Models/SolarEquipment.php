<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A panel, inverter or other part offered in solar analyses. A panel's sale price sets the system price per panel. */
class SolarEquipment extends Model
{
    public const KINDS = ['panel', 'inverter', 'battery', 'other'];

    protected $table = 'solar_equipment';

    protected $fillable = ['kind', 'manufacturer', 'model', 'watts', 'warranty_years', 'cost_cents', 'sale_price_cents', 'active'];

    protected function casts(): array
    {
        return ['watts' => 'float', 'warranty_years' => 'integer', 'cost_cents' => 'integer', 'sale_price_cents' => 'integer', 'active' => 'boolean'];
    }

    public function label(): string
    {
        return trim($this->manufacturer.' '.$this->model);
    }
}
