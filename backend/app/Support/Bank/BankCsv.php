<?php

namespace App\Support\Bank;

use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/**
 * Reads the CSV files banks let people download. Knows the column names US banks and cards use, skips
 * summary lines above the headings (Bank of America), and reads files without headings (Wells Fargo).
 */
final class BankCsv
{
    public const MAX_ROWS = 5000;

    private const COLUMNS = [
        'date' => ['posting date', 'post date', 'posted date', 'date posted', 'date', 'transaction date', 'trans. date', 'trans date', 'booking date', 'effective date'],
        'description' => ['description', 'payee', 'merchant', 'name', 'transaction description', 'original description', 'details', 'memo'],
        'amount' => ['amount', 'transaction amount', 'amount (usd)', 'amount usd'],
        'out' => ['debit', 'debits', 'debit amount', 'amount debit', 'withdrawal', 'withdrawals', 'withdrawal amount', 'money out', 'paid out'],
        'in' => ['credit', 'credits', 'credit amount', 'amount credit', 'deposit', 'deposits', 'deposit amount', 'money in', 'paid in'],
        'check' => ['check or slip #', 'check number', 'check #', 'check', 'check no', 'check no.', 'cheque number', 'check/serial #'],
        'direction' => ['transaction type', 'trans type', 'trans. type', 'debit/credit', 'credit/debit', 'dr/cr', 'cr/dr', 'type'],
    ];

    /**
     * @param  bool  $flip  the file shows money out as a positive amount (American Express, Discover)
     * @return array{rows: list<array<string, mixed>>, skipped: list<array{row: int, reason: string}>}
     */
    public static function read(string $path, bool $flip): array
    {
        $lines = self::cells($path);
        [$columns, $start] = self::columns($lines);
        $rows = [];
        $skipped = [];
        $times = [];
        $byType = isset($columns['amount'], $columns['direction']) && self::signsAreInTypeColumn(array_slice($lines, $start), $columns);
        foreach (array_slice($lines, $start, null, true) as $number => $cells) {
            $cell = fn (string $field): string => isset($columns[$field]) ? trim((string) ($cells[$columns[$field]] ?? '')) : '';
            if (trim(implode('', $cells)) === '') {
                continue;
            }
            $date = self::date($cell('date'));
            $cents = isset($columns['amount']) ? self::cents($cell('amount')) : self::twoColumns($cell('in'), $cell('out'));
            if ($date === null || $cents === null) {
                // Balance lines, totals and pending lines without a date.
                $skipped[] = ['row' => $number + 1, 'reason' => $date === null ? 'No date' : 'No amount'];

                continue;
            }
            if ($cents === 0) {
                continue;
            }
            $out = $byType ? self::isMoneyOut($cell('direction')) : null;
            if ($out !== null) {
                $cents = $out ? -$cents : $cents;
            } elseif ($flip && isset($columns['amount'])) {
                $cents = -$cents;
            }
            $description = mb_substr(trim((string) preg_replace('/\s+/u', ' ', $cell('description'))) ?: 'Bank transaction', 0, 255);
            $check = ltrim($cell('check'), '0');
            if ($check === '' && preg_match('/\A(?:check|chk)\s*#?\s*0*(\d{1,9})\z/i', $description, $found)) {
                $check = $found[1];
            }
            // Two equal lines on one day are two transactions; the same file again brings nothing new.
            $same = $date.'|'.$cents.'|'.mb_strtolower($description);
            $times[$same] = ($times[$same] ?? 0) + 1;
            $rows[] = [
                'external_id' => 'csv:'.sha1($same.'|'.$times[$same]), 'posted_on' => $date, 'amount_cents' => $cents, 'description' => $description,
                'merchant_key' => BankSync::merchantKey($description), 'check_number' => ctype_digit($check) && strlen($check) <= 9 ? (int) $check : null,
            ];
        }
        if ($rows === []) {
            throw ValidationException::withMessages(['file' => 'No transactions were found in that file.']);
        }

        return ['rows' => $rows, 'skipped' => $skipped];
    }

    /** @return list<list<string>> */
    private static function cells(string $path): array
    {
        $text = (string) file_get_contents($path);
        $text = (string) preg_replace('/^\xEF\xBB\xBF/', '', $text);
        if (! mb_check_encoding($text, 'UTF-8')) {
            $text = mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
        }
        $handle = fopen('php://temp', 'r+');
        fwrite($handle, $text);
        rewind($handle);
        $delimiter = substr_count($text, ';') > substr_count($text, ',') ? ';' : (substr_count($text, "\t") > substr_count($text, ',') ? "\t" : ',');
        $lines = [];
        while (($cells = fgetcsv($handle, 0, $delimiter, '"', '')) !== false) {
            $lines[] = array_map('strval', $cells);
            if (count($lines) > self::MAX_ROWS + 20) {
                fclose($handle);
                throw ValidationException::withMessages(['file' => 'The file can hold up to 5,000 transactions. Download a shorter period.']);
            }
        }
        fclose($handle);

        return $lines;
    }

    /**
     * @param  list<list<string>>  $lines
     * @return array{0: array<string, int>, 1: int} column per field, and the first line of data
     */
    private static function columns(array $lines): array
    {
        foreach (array_slice($lines, 0, 15) as $number => $cells) {
            $titles = array_map(fn (string $cell): string => mb_strtolower(trim($cell)), $cells);
            $columns = [];
            foreach (self::COLUMNS as $field => $names) {
                foreach ($names as $name) {
                    $at = array_search($name, $titles, true);
                    if ($at !== false && ! in_array($at, $columns, true)) {
                        $columns[$field] = $at;
                        break;
                    }
                }
            }
            if (isset($columns['date'], $columns['description']) && (isset($columns['amount']) || isset($columns['in'], $columns['out']))) {
                return [$columns, $number + 1];
            }
        }
        // Wells Fargo: date, amount, *, check number, description.
        $first = $lines[0] ?? [];
        if (count($first) === 5 && self::date(trim($first[0])) !== null && self::cents(trim($first[1])) !== null) {
            return [['date' => 0, 'amount' => 1, 'check' => 3, 'description' => 4], 0];
        }
        throw ValidationException::withMessages(['file' => 'The file needs a Date column, a Description column, and an Amount column (or Debit and Credit columns). Download the transactions from your bank as CSV.']);
    }

    /**
     * Some banks (Capital One 360) can write every amount without a minus sign and say in a type column whether it
     * is a debit or a credit. When any amount has a sign, the signs are right and the type column isn't used.
     *
     * @param  list<list<string>>  $lines
     * @param  array<string, int>  $columns
     */
    private static function signsAreInTypeColumn(array $lines, array $columns): bool
    {
        $out = false;
        foreach ($lines as $cells) {
            $cents = self::cents(trim((string) ($cells[$columns['amount']] ?? '')));
            if ($cents !== null && $cents < 0) {
                return false;
            }
            $out = $out || ($cents !== null && self::isMoneyOut(trim((string) ($cells[$columns['direction']] ?? ''))) === true);
        }

        return $out;
    }

    /** null when the text names neither direction, such as "Sale". */
    private static function isMoneyOut(string $type): ?bool
    {
        return match (true) {
            preg_match('/\A(?:debit|dr|withdrawal)\b/i', $type) === 1 => true,
            preg_match('/\A(?:credit|cr|deposit)\b/i', $type) === 1 => false,
            default => null,
        };
    }

    /** "3/14/2026", "3-14-26" or "2026-03-14" as 2026-03-14. */
    public static function date(string $value): ?string
    {
        if (preg_match('#\A(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\z#', $value, $part)) {
            [$month, $day, $year] = [(int) $part[1], (int) $part[2], (int) $part[3]];
            $year += $year < 100 ? 2000 : 0;
        } elseif (preg_match('/\A(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?\z/', $value, $part)) {
            [$year, $month, $day] = [(int) $part[1], (int) $part[2], (int) $part[3]];
        } else {
            return null;
        }

        return checkdate($month, $day, $year) && $year >= 1990 && $year <= 2100 ? CarbonImmutable::create($year, $month, $day)->toDateString() : null;
    }

    /** "$1,234.50", "-12.00", "(12.00)" and "12.00-" as signed cents. */
    public static function cents(string $value): ?int
    {
        $value = str_replace(['$', ',', ' ', "\u{2212}"], ['', '', '', '-'], $value);
        $negative = str_starts_with($value, '-') || str_ends_with($value, '-') || (str_starts_with($value, '(') && str_ends_with($value, ')'));
        $number = trim($value, '+-()');
        if (! preg_match('/\A(\d{0,9})(?:\.(\d{1,2}))?\z/', $number, $part) || $number === '') {
            return null;
        }

        return ($negative ? -1 : 1) * ((int) $part[1] * 100 + (int) str_pad($part[2] ?? '', 2, '0'));
    }

    private static function twoColumns(string $in, string $out): ?int
    {
        $deposit = self::cents($in);
        $withdrawal = self::cents($out);

        // Some banks write withdrawals with a minus sign, some without.
        return $deposit === null && $withdrawal === null ? null : abs($deposit ?? 0) - abs($withdrawal ?? 0);
    }
}
