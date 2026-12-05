<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A named tax that staff pick for estimate and invoice lines. Lines keep a copy, so editing a rate never changes saved documents. */
class TaxRate extends Model
{
    protected $fillable = ['name', 'rate_milli'];

    protected function casts(): array
    {
        return ['rate_milli' => 'integer', 'archived_at' => 'datetime'];
    }

    /** @return array{id: int, name: string, rate_milli: int, archived: bool} */
    public function present(): array
    {
        return ['id' => $this->id, 'name' => $this->name, 'rate_milli' => $this->rate_milli, 'archived' => $this->archived_at !== null];
    }
}
