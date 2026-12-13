<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * The business details printed on sales PDFs. A single row (id 1); the logo is kept as base64 so
 * dompdf can embed it without file or network access.
 */
class CompanyProfile extends Model
{
    public const SINGLETON_ID = 1;

    public const LOGO_TYPES = ['image/png', 'image/jpeg'];

    public const LOGO_MAX_KB = 300;

    public $incrementing = false;

    protected $fillable = ['name', 'address', 'phone', 'email', 'website', 'tax_id'];

    protected $hidden = ['logo_data'];

    protected function casts(): array
    {
        return ['pdf_layout' => 'array'];
    }

    public static function current(): self
    {
        return self::query()->find(self::SINGLETON_ID) ?? new self(['name' => null]);
    }

    public function logoDataUri(): ?string
    {
        return filled($this->logo_data) && in_array($this->logo_mime, self::LOGO_TYPES, true)
            ? 'data:'.$this->logo_mime.';base64,'.$this->logo_data
            : null;
    }

    /** @return array<string, mixed> */
    public function present(): array
    {
        return [
            'name' => $this->name, 'address' => $this->address, 'phone' => $this->phone, 'email' => $this->email,
            'website' => $this->website, 'tax_id' => $this->tax_id, 'logo' => $this->logoDataUri(),
        ];
    }
}
