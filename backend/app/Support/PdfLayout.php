<?php

namespace App\Support;

use App\Models\CompanyProfile;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Support\Facades\File;
use Illuminate\Validation\Rule;

/**
 * How every PDF is laid out (legacy Settings > PDF): paper size and orientation, type size, the
 * colour of table headings, whether the status prints, page numbers, a footer line, and where the
 * signing record goes on contracts and proposals. Stored on the company profile; administrators change it.
 */
final class PdfLayout
{
    public const PAPERS = ['letter', 'a4', 'legal'];

    public const ORIENTATIONS = ['portrait', 'landscape'];

    /** Base type size in px for each choice. */
    public const FONT_SIZES = ['small' => 9.5, 'normal' => 10.5, 'large' => 12.0];

    public const SIGNING_RECORD = ['top', 'bottom'];

    public const FOOTER_MAX = 300;

    public const DEFAULTS = [
        'paper' => 'letter',
        'orientation' => 'portrait',
        'font_size' => 'normal',
        // Empty means the brand colour from Appearance.
        'heading_color' => '',
        'show_status' => true,
        'page_numbers' => true,
        'footer' => '',
        'signing_record' => 'top',
    ];

    /** @var array<string, mixed> */
    public readonly array $values;

    /** @param array<string, mixed> $values */
    private function __construct(array $values)
    {
        $this->values = $values;
    }

    public static function current(?CompanyProfile $company = null): self
    {
        $company ??= CompanyProfile::current();

        return self::from(is_array($company->pdf_layout) ? $company->pdf_layout : []);
    }

    /** Fills gaps with the defaults and drops anything unknown or malformed. */
    public static function from(array $stored): self
    {
        $values = self::DEFAULTS;
        foreach (['paper' => self::PAPERS, 'orientation' => self::ORIENTATIONS, 'font_size' => array_keys(self::FONT_SIZES), 'signing_record' => self::SIGNING_RECORD] as $key => $allowed) {
            if (in_array($stored[$key] ?? null, $allowed, true)) {
                $values[$key] = $stored[$key];
            }
        }
        if (is_string($stored['heading_color'] ?? null) && preg_match('/\A#[0-9a-fA-F]{6}\z/', $stored['heading_color'])) {
            $values['heading_color'] = strtolower($stored['heading_color']);
        }
        foreach (['show_status', 'page_numbers'] as $key) {
            if (is_bool($stored[$key] ?? null)) {
                $values[$key] = $stored[$key];
            }
        }
        if (is_string($stored['footer'] ?? null)) {
            $values['footer'] = mb_substr(trim($stored['footer']), 0, self::FOOTER_MAX);
        }

        return new self($values);
    }

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'paper' => ['required', Rule::in(self::PAPERS)],
            'orientation' => ['required', Rule::in(self::ORIENTATIONS)],
            'font_size' => ['required', Rule::in(array_keys(self::FONT_SIZES))],
            'heading_color' => ['present', 'nullable', 'string', 'regex:/\A#[0-9a-fA-F]{6}\z/'],
            'show_status' => ['required', 'boolean'],
            'page_numbers' => ['required', 'boolean'],
            'footer' => ['present', 'nullable', 'string', 'max:'.self::FOOTER_MAX],
            'signing_record' => ['required', Rule::in(self::SIGNING_RECORD)],
        ];
    }

    /** @param array<string, mixed> $input validated by rules() */
    public static function store(array $input): self
    {
        $layout = self::from([
            ...$input,
            'heading_color' => (string) ($input['heading_color'] ?? ''),
            'footer' => str_replace("\r\n", "\n", (string) ($input['footer'] ?? '')),
            'show_status' => (bool) $input['show_status'],
            'page_numbers' => (bool) $input['page_numbers'],
        ]);
        $profile = CompanyProfile::query()->find(CompanyProfile::SINGLETON_ID) ?? (new CompanyProfile)->forceFill(['id' => CompanyProfile::SINGLETON_ID]);
        $profile->pdf_layout = $layout->values;
        $profile->save();

        return $layout;
    }

    public function showStatus(): bool
    {
        return $this->values['show_status'];
    }

    public function signingRecordFirst(): bool
    {
        return $this->values['signing_record'] === 'top';
    }

    /** The heading colour, or the brand colour when none is set. */
    public function headingColor(string $brand): string
    {
        return $this->values['heading_color'] !== '' ? $this->values['heading_color']
            : (preg_match('/\A#[0-9a-fA-F]{6}\z/', $brand) ? $brand : '#245ba0');
    }

    /** White or near-black text, whichever reads better on the heading colour. */
    public static function textOn(string $hex): string
    {
        $channel = function (string $part): float {
            $value = hexdec($part) / 255;

            return $value <= 0.03928 ? $value / 12.92 : (($value + 0.055) / 1.055) ** 2.4;
        };
        [$r, $g, $b] = array_map($channel, str_split(substr($hex, 1), 2));
        $luminance = 0.2126 * $r + 0.7152 * $g + 0.0722 * $b;

        return (1.05 / ($luminance + 0.05)) >= (($luminance + 0.05) / 0.0662) ? '#ffffff' : '#16243a';
    }

    /** The heading colour when it reads well as text on white, else the body ink (for the brand name). */
    public static function inkFor(string $hex): string
    {
        return self::textOn($hex) === '#ffffff' ? $hex : '#16243a';
    }

    public function fontSize(): float
    {
        return self::FONT_SIZES[$this->values['font_size']];
    }

    /** The footer as escaped HTML, fixed to the bottom of every page, or nothing. Place it first in <body>. */
    public function footerHtml(): string
    {
        return $this->values['footer'] !== '' ? '<div class="pdf-footer">'.nl2br(e($this->values['footer'])).'</div>' : '';
    }

    /** Styles every PDF shares: page margins, body type and the footer. */
    public function baseCss(): string
    {
        $bottom = $this->values['footer'] !== '' ? 84 : 56;

        return '@page { margin: 48px 48px '.$bottom.'px; }
body { font-family: "DejaVu Sans", sans-serif; font-size: '.$this->fontSize().'px; color: #16243a; line-height: 1.45; }
.pdf-footer { position: fixed; bottom: -'.($bottom - 14).'px; left: 0; right: 90px; font-size: 8px; color: #4a5568; line-height: 1.35; }';
    }

    /** A dompdf instance that can't reach the network or run PHP, on the chosen paper. */
    public function dompdf(): Dompdf
    {
        $cache = storage_path('framework/cache/dompdf');
        File::ensureDirectoryExists($cache);
        $pdf = new Dompdf(new Options([
            'isRemoteEnabled' => false,
            'isPhpEnabled' => false,
            'isJavascriptEnabled' => false,
            'isHtml5ParserEnabled' => true,
            'defaultFont' => 'DejaVu Sans',
            'fontCache' => $cache,
            'tempDir' => $cache,
            'chroot' => [$cache],
        ]));
        $pdf->setPaper($this->values['paper'], $this->values['orientation']);

        return $pdf;
    }

    /** Renders the HTML on the chosen paper, adds "Page 1 of 2" when wanted, and returns the PDF bytes. */
    public function render(string $html): string
    {
        $pdf = $this->dompdf();
        $pdf->loadHtml($html, 'UTF-8');
        $pdf->render();
        if ($this->values['page_numbers']) {
            $canvas = $pdf->getCanvas();
            $font = $pdf->getFontMetrics()->getFont('DejaVu Sans');
            if ($font !== null) {
                $canvas->page_text($canvas->get_width() - 48 - 72, $canvas->get_height() - 34, __('Page {PAGE_NUM} of {PAGE_COUNT}'), $font, 8, [0.29, 0.33, 0.41]);
            }
        }

        return (string) $pdf->output();
    }
}
