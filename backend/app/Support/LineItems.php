<?php

namespace App\Support;

use App\Models\Agreement;
use App\Models\SalesDocument;
use Illuminate\Validation\ValidationException;

/**
 * The priced lines of an estimate, invoice, credit note or proposal: what a form may send, the totals worked out
 * here (never taken from the browser), and the table a proposal's text shows them in.
 */
final class LineItems
{
    public const COLUMNS = ['items', 'subtotal_cents', 'discount_cents', 'discount_percent_bp', 'tax_basis_points', 'tax_cents', 'adjustment_cents'];

    /** @return array<string, mixed> */
    public static function rules(bool $required = true): array
    {
        return [
            'discount_cents' => ['nullable', 'integer', 'between:0,100000000000'],
            'discount_percent_bp' => ['nullable', 'integer', 'between:0,10000'],
            'adjustment_cents' => ['nullable', 'integer', 'between:-100000000000,100000000000'],
            'tax_basis_points' => ['nullable', 'integer', 'between:0,5000'],
            'items' => $required ? ['required', 'list', 'array', 'min:1', 'max:100'] : ['nullable', 'list', 'array', 'max:100'],
            'items.*' => ['required', 'array:description,details,unit,quantity,unit_cents,taxes,optional,selected'],
            'items.*.description' => ['required', 'string', 'max:200'],
            'items.*.details' => ['nullable', 'string', 'max:5000'],
            'items.*.unit' => ['nullable', 'string', 'max:20'],
            // An optional line is offered beside the rest; only a selected one counts in the total.
            'items.*.optional' => ['nullable', 'boolean'],
            'items.*.selected' => ['nullable', 'boolean'],
            'items.*.quantity' => ['required', 'numeric', 'decimal:0,2', 'between:0.01,100000'],
            'items.*.unit_cents' => ['required', 'integer', 'between:0,1000000000'],
            'items.*.taxes' => ['nullable', 'list', 'array', 'max:3'],
            'items.*.taxes.*' => ['required', 'array:name,rate_milli'],
            'items.*.taxes.*.name' => ['required', 'string', 'max:60'],
            'items.*.taxes.*.rate_milli' => ['required', 'integer', 'between:0,100000'],
        ];
    }

    /**
     * The lines as they are stored, with every total.
     *
     * @param  array<string, mixed>  $input  validated by rules()
     * @return array{items: list<array<string, mixed>>, tax_basis_points: int, discount_percent_bp: int|null, subtotal_cents: int, discount_cents: int, tax_cents: int, adjustment_cents: int, total_cents: int}
     */
    public static function values(array $input): array
    {
        $items = [];
        foreach ($input['items'] as $item) {
            $quantity = round((float) $item['quantity'], 2);
            $taxes = [];
            foreach ($item['taxes'] ?? [] as $tax) {
                // The same named rate twice on one line would tax it twice.
                $taxes[trim($tax['name']).'|'.(int) $tax['rate_milli']] = ['name' => trim($tax['name']), 'rate_milli' => (int) $tax['rate_milli']];
            }
            $items[] = array_filter([
                'description' => $item['description'],
                'details' => filled($item['details'] ?? null) ? $item['details'] : null,
                'unit' => filled($item['unit'] ?? null) ? $item['unit'] : null,
                'optional' => ($item['optional'] ?? false) ? true : null,
                'selected' => ($item['optional'] ?? false) ? (bool) ($item['selected'] ?? true) : null,
                'quantity' => $quantity == floor($quantity) ? (int) $quantity : $quantity,
                'unit_cents' => (int) $item['unit_cents'],
                'taxes' => array_values($taxes) ?: null,
            ], fn ($value) => $value !== null);
        }
        if (SalesDocument::hasLineTaxes($items) && (int) ($input['tax_basis_points'] ?? 0) > 0) {
            throw ValidationException::withMessages(['tax_basis_points' => 'Use either taxes on lines or one tax rate for the whole document, not both.']);
        }
        // A percentage discount is worked out from the subtotal each time the lines change.
        $percent = (int) ($input['discount_percent_bp'] ?? 0);
        $discount = $percent > 0
            ? SalesDocument::percentOf(SalesDocument::totals($items, 0, 0)['subtotal_cents'], $percent)
            : (int) ($input['discount_cents'] ?? 0);
        $totals = SalesDocument::totals($items, $discount, (int) ($input['tax_basis_points'] ?? 0), (int) ($input['adjustment_cents'] ?? 0));
        if ($totals['subtotal_cents'] > 100_000_000_000) {
            throw ValidationException::withMessages(['items' => 'The total exceeds the document limit.']);
        }
        if ($discount > $totals['subtotal_cents']) {
            throw ValidationException::withMessages(['discount_cents' => 'The discount can’t be more than the subtotal.']);
        }
        if ($totals['total_cents'] < 0) {
            throw ValidationException::withMessages(['adjustment_cents' => 'The adjustment can’t bring the total below zero.']);
        }

        return ['items' => $items, 'tax_basis_points' => (int) ($input['tax_basis_points'] ?? 0), 'discount_percent_bp' => $percent > 0 ? $percent : null] + $totals;
    }

    /** "2.5", without zeros that say nothing. */
    public static function quantity(array $item): string
    {
        return self::trim((float) $item['quantity'], 2).(filled($item['unit'] ?? null) ? ' '.$item['unit'] : '');
    }

    /** The proposal's lines and totals as a table for its text and its PDF, everything escaped. */
    public static function html(Agreement $proposal): string
    {
        if (empty($proposal->items)) {
            return '';
        }
        $rows = '';
        foreach ($proposal->items as $index => $item) {
            $under = [];
            if (filled($item['details'] ?? null)) {
                $under[] = '<div class="details">'.str_replace("\n", '<br>', e(str_replace("\r\n", "\n", $item['details']))).'</div>';
            }
            if ($item['optional'] ?? false) {
                $under[] = '<div class="muted">'.(SalesDocument::leftOut($item) ? 'Optional, not in the total' : 'Optional').'</div>';
            }
            $rows .= '<tr><td class="n">'.($index + 1).'</td><td><strong>'.e($item['description']).'</strong>'.implode('', $under).'</td><td class="r">'.e(self::quantity($item)).'</td>'
                .'<td class="r">'.self::money((int) $item['unit_cents']).'</td><td class="r">'.(implode('<br>', array_map(fn (array $tax): string => e($tax['name'].' '.self::trim($tax['rate_milli'] / 1000, 3).'%'), $item['taxes'] ?? [])) ?: '0%').'</td>'
                .'<td class="r">'.self::money(SalesDocument::lineCents($item)).'</td></tr>';
        }
        $totals = implode('', array_map(fn (array $row): string => '<tr'.($row[0] === 'Total' ? ' class="grand"' : '').'><th>'.e($row[0]).'</th><td>'.e($row[1]).'</td></tr>', self::totals($proposal)));

        return '<table class="proposal-items"><thead><tr><th class="n">#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Tax</th><th class="r">Amount</th></tr></thead><tbody>'.$rows.'</tbody></table>'
            .'<table class="proposal-totals"><tbody>'.$totals.'</tbody></table>';
    }

    /** The same for a proposal written as plain text. */
    public static function text(Agreement $proposal): string
    {
        if (empty($proposal->items)) {
            return '';
        }
        $lines = [];
        foreach ($proposal->items as $index => $item) {
            $lines[] = ($index + 1).'. '.$item['description'].': '.self::quantity($item).' × '.self::money((int) $item['unit_cents']).' = '.self::money(SalesDocument::lineCents($item))
                .(($item['optional'] ?? false) ? (SalesDocument::leftOut($item) ? ' (optional, not in the total)' : ' (optional)') : '');
            if (filled($item['details'] ?? null)) {
                $lines[] = str_replace("\r\n", "\n", $item['details']);
            }
        }

        return implode("\n", [...$lines, '', ...array_map(fn (array $row): string => $row[0].': '.$row[1], self::totals($proposal))]);
    }

    /** @return list<array{0: string, 1: string}> */
    private static function totals(Agreement $proposal): array
    {
        $rows = [['Subtotal', self::money($proposal->subtotal_cents)]];
        if ($proposal->discount_cents > 0) {
            $rows[] = ['Discount'.($proposal->discount_percent_bp ? ' ('.self::trim($proposal->discount_percent_bp / 100, 2).'%)' : ''), '−'.self::money($proposal->discount_cents)];
        }
        foreach ($proposal->taxBreakdown() as $tax) {
            $rows[] = [$tax['name'].' ('.self::trim($tax['rate_milli'] / 1000, 3).'%)', self::money($tax['cents'])];
        }
        if ($proposal->adjustment_cents !== 0) {
            $rows[] = ['Adjustment', self::money($proposal->adjustment_cents)];
        }

        return [...$rows, ['Total', self::money($proposal->value_cents)]];
    }

    public static function money(int $cents): string
    {
        return ($cents < 0 ? '−' : '').'$'.number_format(abs($cents) / 100, 2);
    }

    private static function trim(float $number, int $decimals): string
    {
        $text = number_format($number, $decimals, '.', '');

        return str_contains($text, '.') ? rtrim(rtrim($text, '0'), '.') : $text;
    }
}
