<?php

namespace App\Support;

use Illuminate\Http\Response;

/** A CSV file for Excel or Google Sheets. */
final class CsvFile
{
    /** @param list<list<string|int|float|null>> $lines */
    public static function download(string $name, array $lines): Response
    {
        $file = fopen('php://temp', 'r+');
        fwrite($file, "\xEF\xBB\xBF");
        foreach ($lines as $line) {
            fputcsv($file, array_map(self::cell(...), $line), escape: '');
        }
        rewind($file);

        return response((string) stream_get_contents($file), 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="'.$name.'-'.BusinessDay::date().'.csv"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** A cell a spreadsheet can't run as a formula. */
    private static function cell(string|int|float|null $value): string
    {
        $value = (string) $value;

        return preg_match('/^[=+\-@\t\r]/', $value) === 1 && ! is_numeric($value) ? "'".$value : $value;
    }
}
