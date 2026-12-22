<?php

namespace App\Models;

use App\Support\BusinessDay;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A service or product customers can order in the online store. */
#[Hidden(['image_blob'])]
class StoreProduct extends Model
{
    protected $fillable = ['name', 'category', 'description', 'unit', 'price_cents', 'sale_price_cents', 'sale_ends_on', 'active'];

    protected function casts(): array
    {
        return ['price_cents' => 'integer', 'sale_price_cents' => 'integer', 'sale_ends_on' => 'date', 'active' => 'boolean'];
    }

    /** The sale price while the sale runs, otherwise the regular price. */
    public function currentPrice(): int
    {
        $onSale = $this->sale_price_cents !== null && $this->sale_price_cents < $this->price_cents
            && ($this->sale_ends_on === null || ! $this->sale_ends_on->isBefore(BusinessDay::today()));

        return $onSale ? $this->sale_price_cents : $this->price_cents;
    }

    public function options(): HasMany
    {
        return $this->hasMany(StoreProductOption::class)->orderBy('sort')->orderBy('id');
    }

    public function imagePath(): ?string
    {
        return $this->image_blob === null ? null : 'store-images/'.$this->image_blob;
    }

    /** @return array<string, mixed> */
    public function present(bool $staff = false): array
    {
        return [
            'id' => $this->id, 'name' => $this->name, 'category' => $this->category, 'description' => $this->description, 'unit' => $this->unit,
            'price_cents' => $this->price_cents, 'current_price_cents' => $this->currentPrice(),
            'has_image' => $this->image_blob !== null, 'image_version' => $this->updated_at?->getTimestamp(),
            'options' => $this->options->map(fn (StoreProductOption $o): array => ['id' => $o->id, 'group' => $o->group_name, 'label' => $o->label, 'price_cents' => $o->price_cents])->values(),
        ] + ($staff ? ['sale_price_cents' => $this->sale_price_cents, 'sale_ends_on' => $this->sale_ends_on?->toDateString(), 'active' => $this->active] : []);
    }
}
