<?php

namespace App\Models;

use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/**
 * Numbering for estimates, invoices and credit notes: a prefix, the next number, zero padding and a format,
 * matching the legacy CRM's options (number based, year based, number-YY and number-MM-YY).
 */
class DocumentNumberSequence extends Model
{
    public const FORMATS = ['number', 'year_number', 'number_yy', 'number_mm_yy'];

    protected $primaryKey = 'kind';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = ['kind', 'prefix', 'next_number', 'padding', 'format', 'default_notes', 'default_terms'];

    protected function casts(): array
    {
        return ['next_number' => 'integer', 'padding' => 'integer'];
    }

    public static function format(string $prefix, int $number, int $padding, string $format, CarbonImmutable $date): string
    {
        $digits = str_pad((string) $number, $padding, '0', STR_PAD_LEFT);

        return $prefix.match ($format) {
            'year_number' => $date->format('Y').'/'.$digits,
            'number_yy' => $digits.'-'.$date->format('y'),
            'number_mm_yy' => $digits.'-'.$date->format('m').'-'.$date->format('y'),
            default => $digits,
        };
    }

    /** The number the next document of this kind would get, without taking it. */
    public function preview(?CarbonImmutable $date = null): string
    {
        return self::format($this->prefix, $this->next_number, $this->padding, $this->format, $date ?? BusinessDay::today());
    }

    /**
     * Take the next free number for a kind. Numbers already used (for example by imported documents) are skipped.
     */
    public static function take(string $kind, ?CarbonImmutable $date = null): string
    {
        $date ??= BusinessDay::today();

        return DB::transaction(function () use ($kind, $date): string {
            $sequence = self::query()->lockForUpdate()->find($kind)
                ?? self::query()->create(['kind' => $kind, 'prefix' => ['estimate' => 'EST-', 'credit_note' => 'CN-'][$kind] ?? 'INV-']);
            $number = max(1, $sequence->next_number);
            for ($tries = 0; $tries < 1000; $tries++, $number++) {
                $candidate = self::format($sequence->prefix, $number, $sequence->padding, $sequence->format, $date);
                if (! SalesDocument::withTrashed()->where('kind', $kind)->where('number', $candidate)->exists()) {
                    break;
                }
            }
            $sequence->forceFill(['next_number' => $number + 1])->save();

            return $candidate;
        });
    }
}
