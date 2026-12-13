<?php

namespace App\Support;

use Illuminate\Support\Str;

/** Reads a spreadsheet saved as CSV: commas or semicolons, a heading row, Excel's BOM and Windows-1252 text. */
final class CsvTable
{
    /**
     * @param  array<string, string>  $headings  lower-cased column titles mapped to field names
     * @return array{0: list<?string>, 1: array<int, list<string>>} field per column, and rows keyed by their line number
     */
    public static function read(string $path, array $headings, int $maxRows): array
    {
        $handle = fopen($path, 'r');
        $first = (string) fgets($handle);
        rewind($handle);
        // Spreadsheets saved for Europe often use semicolons.
        $delimiter = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
        $heading = fgetcsv($handle, 0, $delimiter, '"', '') ?: [];
        $columns = array_map(function ($title) use ($headings) {
            $key = Str::lower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $title)));

            return $headings[$key] ?? null;
        }, $heading);
        $rows = [];
        $line = 1;
        while (($cells = fgetcsv($handle, 0, $delimiter, '"', '')) !== false) {
            $line++;
            if (count($rows) > $maxRows) {
                break;
            }
            $rows[$line] = array_map(fn ($cell) => mb_check_encoding((string) $cell, 'UTF-8') ? (string) $cell : mb_convert_encoding((string) $cell, 'UTF-8', 'Windows-1252'), $cells);
        }
        fclose($handle);

        return [$columns, $rows];
    }

    /** @param  list<?string>  $columns  @return array<string, string> the row's non-empty cells by field name */
    public static function values(array $columns, array $cells): array
    {
        $values = [];
        foreach ($columns as $index => $field) {
            if ($field !== null && trim((string) ($cells[$index] ?? '')) !== '') {
                $values[$field] = trim((string) $cells[$index]);
            }
        }

        return $values;
    }
}
