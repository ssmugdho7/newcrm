<?php

namespace App\Support\Legacy;

use App\Support\SafeHtml;
use Illuminate\Support\Str;

/** Priced lines of the legacy CRM (its "itemable" table), for the commands that fill in what the import left behind. */
trait ReadsLegacyLines
{
    /** The import joined a line's name and long description and cut both at 200 characters. */
    private function importedDescription(object $row): string
    {
        $joined = Str::limit(trim(trim((string) ($row->description ?? '')).(filled($row->long_description ?? null) ? ' — '.$this->asImported($row->long_description) : '')) ?: 'Item', 200, '…');
        $label = $this->quantityLabel($row);

        return $label === '' ? $joined : Str::limit($joined, 160, '…').$label;
    }

    /** A quantity the new CRM can't hold is written into the text, and its amount becomes one line. */
    private function quantityLabel(object $row): string
    {
        $quantity = (float) ($row->qty ?? 1);

        return abs($quantity * 100 - round($quantity * 100)) >= 0.0001 || $quantity < 0.01 || $quantity > 100000
            ? ' ('.rtrim(rtrim(number_format($quantity, 4, '.', ''), '0'), '.').' × '.number_format((float) ($row->rate ?? 0), 2).')' : '';
    }

    /** The line's own name, long description, unit and "optional". @return array<string, mixed> */
    private function lineTexts(object $row): array
    {
        $label = $this->quantityLabel($row);
        $name = trim((string) ($row->description ?? ''));
        $details = $this->text($row->long_description ?? null, 5000);
        if ($name === '') {
            [$name, $details] = [Str::before((string) $details, "\n") ?: 'Item', str_contains((string) $details, "\n") ? trim(Str::after((string) $details, "\n")) : null];
        }
        $room = 200 - mb_strlen($label);
        if (mb_strlen($name) > $room) {
            $details = Str::limit(trim($name."\n".$details), 5000, '');
            $name = Str::limit($name, $room - 1, '…');
        }
        $optional = (int) ($row->is_optional ?? 0) === 1;

        return array_filter([
            'description' => $name.$label,
            'details' => filled($details) ? $details : null,
            'unit' => $this->text($row->unit ?? null, 20),
            'optional' => $optional ? true : null,
            'selected' => $optional ? (int) ($row->is_selected ?? 1) === 1 : null,
        ], fn ($value): bool => $value !== null);
    }

    /** A long description the way the import wrote it into the line. */
    private function asImported(mixed $html): string
    {
        return trim(html_entity_decode(strip_tags((string) preg_replace('/<br\s*\/?>|<\/p>/i', "\n", (string) $html)), ENT_QUOTES | ENT_HTML5));
    }

    private function text(mixed $value, int $max): ?string
    {
        $text = trim(SafeHtml::typed((string) $value));

        return $text === '' ? null : Str::limit($text, $max, '');
    }
}
