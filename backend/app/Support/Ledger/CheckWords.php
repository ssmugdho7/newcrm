<?php

namespace App\Support\Ledger;

/** The amount line on a check: "One thousand two hundred five and 50/100". */
final class CheckWords
{
    private const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
        'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];

    private const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

    private const SCALES = ['', 'thousand', 'million', 'billion'];

    public static function of(int $cents): string
    {
        $dollars = intdiv(max(0, $cents), 100);
        $words = $dollars === 0 ? 'zero' : self::number($dollars);

        return ucfirst($words).' and '.str_pad((string) (max(0, $cents) % 100), 2, '0', STR_PAD_LEFT).'/100';
    }

    private static function number(int $value): string
    {
        $parts = [];
        $scale = 0;
        while ($value > 0) {
            $chunk = $value % 1000;
            if ($chunk > 0) {
                array_unshift($parts, trim(self::hundreds($chunk).' '.self::SCALES[$scale]));
            }
            $value = intdiv($value, 1000);
            $scale++;
        }

        return implode(' ', $parts);
    }

    private static function hundreds(int $value): string
    {
        $words = [];
        if ($value >= 100) {
            $words[] = self::ONES[intdiv($value, 100)].' hundred';
            $value %= 100;
        }
        if ($value >= 20) {
            $words[] = self::TENS[intdiv($value, 10)].($value % 10 ? '-'.self::ONES[$value % 10] : '');
        } elseif ($value > 0) {
            $words[] = self::ONES[$value];
        }

        return implode(' ', $words);
    }
}
