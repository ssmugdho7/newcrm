<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Illuminate\Http\Response;
use ZipArchive;

/** Notes as an Excel or PDF file, written directly: a list of 5,000 notes would be too much for the page renderer. */
final class NoteFiles
{
    private const SPANISH = ['Title' => 'Título', 'Source' => 'Origen', 'Related record' => 'Registro relacionado', 'Note' => 'Nota', 'Notes' => 'Notas', 'Priority' => 'Prioridad', 'Added by' => 'Agregada por', 'Date' => 'Fecha',
        'Low' => 'Baja', 'Medium' => 'Media', 'High' => 'Alta', 'Urgent' => 'Urgente', 'Customer' => 'Cliente', 'Lead' => 'Prospecto', 'Contract' => 'Contrato', 'Proposal' => 'Propuesta', 'Invoice' => 'Factura', 'Estimate' => 'Estimado',
        'Credit note' => 'Nota de crédito', 'Staff' => 'Personal', 'Ticket' => 'Ticket', 'Project' => 'Proyecto', 'Personal note' => 'Nota personal'];

    /** Widths of the letters of Helvetica from the space to the tilde, in thousandths of the size. */
    private const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

    private static function download(string $file, string $kind, string $type): Response
    {
        return response($file, 200, ['Content-Type' => $type, 'Content-Disposition' => 'attachment; filename="notes-'.BusinessDay::date().'.'.$kind.'"', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    /** @param  list<list<string|int|null>>  $lines  the first one holds the headings */
    public static function xlsx(array $lines): Response
    {
        $xml = '';
        foreach ($lines as $i => $row) {
            $xml .= '<row r="'.($i + 1).'">';
            foreach ($row as $cell) {
                // Excel takes at most 32767 characters in a cell.
                $xml .= is_int($cell) ? "<c><v>{$cell}</v></c>" : '<c t="inlineStr"'.($i ? '' : ' s="1"').'><is><t xml:space="preserve">'.htmlspecialchars(self::printable(mb_substr((string) $cell, 0, 32000)), ENT_XML1 | ENT_QUOTES).'</t></is></c>';
            }
            $xml .= '</row>';
        }
        $head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
        $main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
        $office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        $package = 'http://schemas.openxmlformats.org/package/2006';
        $kind = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
        $path = tempnam(sys_get_temp_dir(), 'notes');
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::OVERWRITE);
        $zip->addFromString('[Content_Types].xml', $head.'<Types xmlns="'.$package.'/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'.$kind.'.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'.$kind.'.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="'.$kind.'.styles+xml"/></Types>');
        $zip->addFromString('_rels/.rels', $head.'<Relationships xmlns="'.$package.'/relationships"><Relationship Id="rId1" Type="'.$office.'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
        $zip->addFromString('xl/workbook.xml', $head.'<workbook xmlns="'.$main.'" xmlns:r="'.$office.'"><sheets><sheet name="Notes" sheetId="1" r:id="rId1"/></sheets></workbook>');
        $zip->addFromString('xl/_rels/workbook.xml.rels', $head.'<Relationships xmlns="'.$package.'/relationships"><Relationship Id="rId1" Type="'.$office.'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'.$office.'/styles" Target="styles.xml"/></Relationships>');
        $zip->addFromString('xl/styles.xml', $head.'<styleSheet xmlns="'.$main.'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf fontId="1" applyFont="1" xfId="0"/></cellXfs></styleSheet>');
        $zip->addFromString('xl/worksheets/sheet1.xml', $head.'<worksheet xmlns="'.$main.'"><cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="4" width="14" customWidth="1"/><col min="5" max="5" width="70" customWidth="1"/><col min="6" max="14" width="18" customWidth="1"/></cols><sheetData>'.$xml.'</sheetData></worksheet>');
        $zip->close();
        $file = (string) file_get_contents($path);
        unlink($path);

        return self::download($file, 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }

    /** Control characters are not allowed in XML. */
    private static function printable(string $text): string
    {
        return preg_replace('/[^\P{C}\t\n]/u', '', $text) ?? '';
    }

    /**
     * A table on Letter paper, lying down, with the heads repeated on every page.
     *
     * @param  list<array<string, mixed>>  $notes  as the list shows them
     */
    public static function pdf(array $notes): Response
    {
        [$left, $top, $bottom, $line] = [36, 576, 40, 11];
        $say = fn (string $word): string => app()->getLocale() === 'es' ? self::SPANISH[$word] ?? $word : $word;
        $columns = [[$say('Title'), 130], [$say('Source'), 64], [$say('Related record'), 108], [$say('Note'), 246], [$say('Priority'), 48], [$say('Added by'), 68], [$say('Date'), 56]];
        $pages = [];
        $page = '';
        $y = 0;
        $text = fn (float $x, float $y, string $words, string $font = 'F1', float $size = 8): string => "BT /{$font} {$size} Tf {$x} {$y} Td (".addcslashes(self::latin($words), '()\\').") Tj ET\n";
        $row = function (array $cells, bool $head) use (&$page, &$y, $columns, $left, $line, $text): void {
            $x = $left;
            foreach ($cells as $i => $lines) {
                foreach ($lines as $n => $words) {
                    $page .= $text($x, $y - 8 - $n * $line, $words, $head || $i === 0 ? 'F2' : 'F1');
                }
                $x += $columns[$i][1];
            }
            $y -= max(array_map('count', $cells)) * $line + 5;
            $page .= "0.85 G 0.5 w {$left} ".($y + 1).' m 756 '.($y + 1)." l S\n";
        };
        $start = function () use (&$page, &$pages, &$y, $columns, $top, $row): void {
            if ($page !== '') {
                $pages[] = $page;
            }
            $page = '';
            $y = $top;
            $row(array_map(fn (array $c) => [$c[0]], $columns), true);
        };
        $start();
        $page .= $text($left, 588, $say('Notes').' ('.count($notes).')', 'F2', 11);
        foreach ($notes as $note) {
            $cells = [$note['title'], $say($note['source']['name']), $note['related']['name'] ?? '-', $note['body'], $say(ucfirst($note['priority'])), $note['by'] ?? '-', CarbonImmutable::parse($note['created_at'])->setTimezone(BusinessDay::ZONE)->toDateString()];
            // The title is bold, which is a little wider.
            $cells = array_map(fn (string $cell, array $column, int $i) => self::wrap($cell, ($column[1] - 6) / ($i === 0 ? 1.1 : 1)), $cells, $columns, array_keys($columns));
            // A long note goes on over the next pages.
            for ($from = 0, $rows = max(array_map('count', $cells)); $from < $rows; $from += $fits) {
                $fits = (int) floor(($y - $bottom - 5) / $line);
                if ($fits < min(3, $rows - $from)) {
                    $start();
                    $fits = (int) floor(($y - $bottom - 5) / $line);
                }
                $row(array_map(fn (array $lines) => array_slice($lines, $from, $fits), $cells), false);
            }
        }
        $pages[] = $page;

        return self::download(self::paper($pages), 'pdf', 'application/pdf');
    }

    /** @return list<string> */
    private static function wrap(string $text, float $room, float $size = 8): array
    {
        $width = fn (string $words): float => array_sum(array_map(fn (string $c) => self::WIDTHS[ord($c) - 32] ?? 556, str_split($words))) * $size / 1000;
        $lines = [];
        foreach (explode("\n", $text) as $paragraph) {
            $now = '';
            // Widths are counted per letter of the PDF, so the text is measured as it is printed.
            foreach (explode(' ', self::latin($paragraph)) as $word) {
                while ($word !== '' && $width($word) > $room) {
                    if ($now !== '') {
                        $lines[] = $now;
                        $now = '';
                    }
                    for ($n = strlen($word); $n > 1 && $width(substr($word, 0, $n)) > $room; $n--);
                    $lines[] = substr($word, 0, $n);
                    $word = substr($word, $n);
                }
                $longer = $now === '' ? $word : $now.' '.$word;
                if ($width($longer === '' ? ' ' : $longer) > $room) {
                    $lines[] = $now;
                    $longer = $word;
                }
                $now = $longer;
            }
            $lines[] = $now;
        }

        return array_map(fn (string $l) => (string) mb_convert_encoding($l, 'UTF-8', 'Windows-1252'), $lines);
    }

    /** The letters the built-in fonts of a PDF have; anything else becomes a question mark. */
    private static function latin(string $text): string
    {
        $before = mb_substitute_character();
        mb_substitute_character(63);
        $out = (string) mb_convert_encoding(preg_replace('/[\x00-\x1F]/', ' ', $text) ?? '', 'Windows-1252', 'UTF-8');
        mb_substitute_character($before);

        return $out;
    }

    /** @param  list<string>  $pages */
    private static function paper(array $pages): string
    {
        $objects = [1 => '<< /Type /Catalog /Pages 2 0 R >>', 3 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', 4 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
        $kids = [];
        foreach ($pages as $i => $page) {
            [$id, $content] = [5 + $i * 2, 6 + $i * 2];
            $number = 'BT /F1 8 Tf 720 22 Td ('.($i + 1).' / '.count($pages).") Tj ET\n";
            $stream = (string) gzcompress($page.$number);
            $kids[] = "{$id} 0 R";
            $objects[$id] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {$content} 0 R >>";
            $objects[$content] = '<< /Length '.strlen($stream)." /Filter /FlateDecode >>\nstream\n{$stream}\nendstream";
        }
        $objects[2] = '<< /Type /Pages /Kids ['.implode(' ', $kids).'] /Count '.count($pages).' >>';
        ksort($objects);
        $pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
        $places = '';
        foreach ($objects as $id => $object) {
            $places .= sprintf("%010d 00000 n \n", strlen($pdf));
            $pdf .= "{$id} 0 obj\n{$object}\nendobj\n";
        }
        $size = count($objects) + 1;

        return $pdf."xref\n0 {$size}\n0000000000 65535 f \n{$places}trailer\n<< /Size {$size} /Root 1 0 R >>\nstartxref\n".strlen($pdf)."\n%%EOF\n";
    }
}
