<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** One choice on a store product, with the price the product costs when it is chosen. */
class StoreProductOption extends Model
{
    protected $fillable = ['store_product_id', 'group_name', 'label', 'price_cents', 'sort'];

    protected function casts(): array
    {
        return ['price_cents' => 'integer', 'sort' => 'integer'];
    }

    public function name(): string
    {
        return $this->group_name === null ? $this->label : "{$this->group_name}: {$this->label}";
    }
}
