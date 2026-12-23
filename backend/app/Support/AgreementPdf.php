<?php

namespace App\Support;

use App\Models\Agreement;
use App\Models\AppearanceSetting;
use App\Models\CompanyProfile;
use App\Models\ContentImage;
use App\Models\CustomerFile;
use App\Services\Appearance\AppearanceService;
use DOMDocument;
use DOMElement;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * A printable PDF of a contract or proposal in the PDF layout: logo and company details, number,
 * who it is for, value and dates, the text (plain or formatted), and the signing record at the top
 * or the bottom. Formatted text was cleaned by SafeHtml before it was stored; images the CRM keeps
 * are embedded, and images on other sites are left out because dompdf may not reach the network.
 */
class AgreementPdf
{
    private const TITLES = ['contract' => 'Contract', 'proposal' => 'Proposal'];

    private const STATUSES = ['draft' => 'Draft', 'sent' => 'Awaiting signature', 'accepted' => 'Signed', 'declined' => 'Declined', 'void' => 'Withdrawn'];

    /** Largest embedded image, so one huge photo can't exhaust memory. */
    private const IMAGE_MAX_BYTES = 3 * 1024 * 1024;

    public static function filename(Agreement $agreement): string
    {
        $name = Str::slug(self::TITLES[$agreement->kind].' '.$agreement->number(), '-');

        return ($name !== '' ? $name : 'agreement').'.pdf';
    }

    /** $staff adds the signer's email and IP address, which only staff see on screen too. */
    public static function render(Agreement $agreement, bool $staff): string
    {
        // Agreement PDFs are in English, page numbers included, whoever opens them.
        return SalesPdf::inLocale('en', fn (): string => PdfLayout::current()->render(self::html($agreement, $staff)));
    }

    public static function html(Agreement $agreement, bool $staff): string
    {
        try {
            $brand = app(AppearanceService::class)->published();
        } catch (Throwable) {
            $brand = AppearanceService::DEFAULTS;
        }
        $layout = PdfLayout::current();
        $color = $layout->headingColor((string) ($brand['primary_color'] ?? ''));
        $money = fn (int $cents): string => '$'.number_format($cents / 100, 2);
        $day = fn ($date): string => $date ? $date->format('M j, Y') : '…';
        $title = self::TITLES[$agreement->kind];
        $account = $agreement->customerAccount;

        $facts = [];
        if ($agreement->value_cents > 0) {
            $facts[] = [$agreement->kind === 'contract' ? 'Contract value' : 'Total', $money($agreement->value_cents)];
        }
        if ($agreement->kind === 'contract' && ($agreement->starts_on || $agreement->ends_on)) {
            $facts[] = ['Term', $day($agreement->starts_on).' – '.$day($agreement->ends_on)];
        }
        if ($agreement->kind === 'proposal' && $agreement->proposal_date) {
            $facts[] = ['Date', $day($agreement->proposal_date)];
        }
        if ($agreement->kind === 'proposal' && $agreement->valid_until) {
            $facts[] = ['Open until', $day($agreement->valid_until)];
        }
        if ($agreement->sent_at) {
            $facts[] = ['Sent', $agreement->sent_at->timezone('America/New_York')->format('M j, Y')];
        }
        $expired = $agreement->status === 'sent' && $agreement->isExpired();
        if ($layout->showStatus() || in_array($agreement->status, ['void', 'draft'], true)) {
            $facts[] = ['Status', $expired ? 'Expired' : self::STATUSES[$agreement->status]];
        }

        if ($account !== null) {
            $party = '<strong>'.e($account->name).'</strong>';
            $address = trim((string) $account->billing_address);
            $party .= $address !== '' ? '<br>'.nl2br(e($address)) : '';
            $party .= filled($account->phone) ? '<br>'.e($account->phone) : '';
        } else {
            $party = '<strong>'.e($agreement->lead?->name ?? '').'</strong>';
        }
        if ($agreement->kind === 'proposal' && (filled($agreement->to_name) || filled($agreement->to_address) || filled($agreement->to_phone) || filled($agreement->to_email))) {
            $to = AgreementMerge::recipient($agreement);
            $party = '<strong>'.e($to['name']).'</strong>'.implode('', array_map(fn (string $line): string => $line === '' ? '' : '<br>'.nl2br(e($line)), [$to['address'], $to['phone'], $to['email']]));
        }

        // A draft shows what the customer will read, so its fields are filled in here too.
        $content = AgreementMerge::initialBlanks($agreement->status === 'draft' ? AgreementMerge::fill($agreement) : (string) $agreement->content);
        $body = ($agreement->content_format ?? 'text') === 'html'
            ? '<div class="body html">'.self::printableHtml($content).'</div>'
            : '<div class="body">'.implode('', array_map(fn (string $block): string => '<p>'.nl2br(e($block)).'</p>', preg_split('/\n{2,}/', str_replace("\r\n", "\n", $content)) ?: [])).'</div>';

        if ($agreement->showsItemsBelow()) {
            $body .= '<div class="body html">'.LineItems::html($agreement).'</div>';
        }

        $signed = $agreement->status === 'accepted' ? self::signingRecord($agreement, $staff) : '';
        $closing = match (true) {
            $agreement->status === 'declined' => '<p class="note">Declined'.($agreement->declined_at ? ' on '.e($agreement->declined_at->timezone('America/New_York')->format('M j, Y')) : '').'.</p>',
            $agreement->status === 'void' => '<p class="note">This '.e($agreement->kind).' was withdrawn.</p>',
            $expired => '<p class="note">This proposal expired on '.e($day($agreement->valid_until)).'.</p>',
            default => '',
        };
        $stamp = match ($agreement->status) {
            'void' => '<div class="stamp">VOID</div>',
            'draft' => '<div class="stamp">DRAFT</div>',
            default => '',
        };
        $factRows = implode('', array_map(fn (array $fact): string => '<tr><th>'.e($fact[0]).'</th><td>'.e($fact[1]).'</td></tr>', $facts));
        $from = SalesPdf::companyBlock(self::company(), (string) ($brand['brand_name'] ?? 'Smart Choice'));

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'.e($title.' '.$agreement->number()).'</title><style>
'.$layout->baseCss().'
.head { width: 100%; border-bottom: 3px solid '.$color.'; padding-bottom: 14px; margin-bottom: 18px; }
.head td { vertical-align: top; }
.brand { font-size: 20px; font-weight: bold; color: '.PdfLayout::inkFor($color).'; }
.logo { max-height: 64px; max-width: 220px; margin-bottom: 6px; }
.company { font-size: .9em; color: #4a5568; margin-top: 4px; }
.kind { text-align: right; font-size: 22px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }
.number { text-align: right; font-size: 12px; color: #4a5568; }
.meta { width: 100%; margin-bottom: 16px; }
.meta td { vertical-align: top; width: 50%; }
.label { font-size: .86em; text-transform: uppercase; letter-spacing: .6px; color: #4a5568; margin-bottom: 3px; }
.facts { margin-left: auto; border-collapse: collapse; }
.facts th { text-align: left; font-weight: normal; color: #4a5568; padding: 2px 14px 2px 0; }
.facts td { text-align: right; padding: 2px 0; }
h1.title { font-size: 15px; margin: 0 0 12px; }
.body p { margin: 0 0 9px; }
.body.html img { max-width: 100%; }
.body.html table { border-collapse: collapse; max-width: 100%; }
.body.html th, .body.html td { padding: 3px 10px 3px 0; text-align: left; vertical-align: top; }
.body.html table.proposal-items { width: 100%; margin: 6px 0 0; }
.body.html .proposal-items th { background: '.$color.'; color: '.PdfLayout::textOn($color).'; padding: 6px 8px; font-size: .9em; }
.body.html .proposal-items td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; }
.body.html .proposal-items .r { text-align: right; white-space: nowrap; }
.body.html .proposal-items .n { width: 18px; }
.proposal-items .details { color: #2d3748; font-size: .92em; margin-top: 2px; }
.proposal-items .muted { color: #4a5568; font-size: .86em; margin-top: 2px; }
.body.html table.proposal-totals { width: 46%; margin: 10px 0 14px auto; }
.body.html .proposal-totals th { font-weight: normal; padding: 4px 8px; }
.body.html .proposal-totals td { text-align: right; padding: 4px 8px; white-space: nowrap; }
.body.html .proposal-totals .grand th, .body.html .proposal-totals .grand td { font-weight: bold; border-top: 1px solid #16243a; }
.body.html h2 { font-size: 1.35em; } .body.html h3 { font-size: 1.2em; } .body.html h4 { font-size: 1.05em; }
.signed { border: 1px solid #cbd5e0; border-left: 4px solid '.$color.'; padding: 10px 12px; margin: 14px 0 18px; page-break-inside: avoid; }
.signed h2 { font-size: 12px; margin: 0 0 4px; }
.signed p { margin: 2px 0; }
.signature { max-height: 80px; max-width: 260px; margin-top: 6px; }
.note { color: #4a5568; font-style: italic; margin-top: 14px; }
.stamp { position: fixed; top: 300px; left: 110px; font-size: 100px; color: rgba(200, 30, 30, .13); transform: rotate(-25deg); }
</style></head><body>'.$layout->footerHtml().$stamp.'
<table class="head"><tr><td>'.$from.'</td>
<td><div class="kind">'.e($title).'</div><div class="number">'.e($agreement->number()).'</div></td></tr></table>
<table class="meta"><tr><td><div class="label">'.($agreement->kind === 'contract' ? 'Between us and' : 'Prepared for').'</div>'.$party.'</td>
<td><table class="facts">'.$factRows.'</table></td></tr></table>
'.($layout->signingRecordFirst() ? $signed : '').'
<h1 class="title">'.e($agreement->title).'</h1>
'.$body.self::exhibits($agreement).$closing.($layout->signingRecordFirst() ? '' : $signed).'
</body></html>';
    }

    /** The names of the attachments that go with the text. The files themselves are on the page where the customer signs. */
    private static function exhibits(Agreement $agreement): string
    {
        $files = $agreement->exhibits;
        if ($files->isEmpty()) {
            return '';
        }

        return '<div class="exhibits"><strong>Attachments</strong><ul>'.$files->map(fn (CustomerFile $file): string => '<li>'.e(ucfirst($file->label)).': '.e($file->name).'</li>')->implode('').'</ul></div>';
    }

    /** Who signed and when (Eastern time), the signature, and for staff the email and IP address. */
    private static function signingRecord(Agreement $agreement, bool $staff): string
    {
        $when = $agreement->accepted_at?->timezone('America/New_York')->format('M j, Y g:i A T');
        $marked = $agreement->marked_signed_at !== null && blank($agreement->signature);
        $html = '<div class="signed"><h2>'.($marked ? 'Marked as signed' : 'Signed').($when ? ' on '.e($when) : '').'</h2>';
        if (filled($agreement->signer_name)) {
            $html .= '<p>Signed by <strong>'.e($agreement->signer_name).'</strong>'.($staff && filled($agreement->signer_email) ? ' ('.e($agreement->signer_email).')' : '').'</p>';
        }
        if ($staff && filled($agreement->signer_ip)) {
            $html .= '<p>From IP address <strong>'.e($agreement->signer_ip).'</strong></p>';
        }
        $signature = (string) $agreement->signature;
        // dompdf decodes PNG through GD; without it the signature is described instead of failing the PDF.
        if (preg_match('#\Adata:image/png;base64,[A-Za-z0-9+/=]+\z#', $signature) && function_exists('imagecreatefrompng')) {
            $html .= '<img class="signature" src="'.e($signature).'" alt="Signature">';
        } elseif ($signature !== '') {
            $html .= '<p class="note">Signed electronically.</p>';
        }

        $initials = (string) $agreement->initials_image;
        if (preg_match('#\Adata:image/png;base64,[A-Za-z0-9+/=]+\z#', $initials) && function_exists('imagecreatefrompng')) {
            $html .= '<img class="signature" style="height: 40px" src="'.e($initials).'" alt="Initials">';
        }

        return $html.'</div>';
    }

    /** The company details with the contract logo, when one is set, in place of the PDF logo. */
    private static function company(): CompanyProfile
    {
        $company = CompanyProfile::current();
        try {
            $media = AppearanceSetting::query()->find(AppearanceSetting::SINGLETON_ID)?->media['contract_logo'] ?? null;
            if (is_array($media) && in_array($media['mime'] ?? null, CompanyProfile::LOGO_TYPES, true) && is_string($media['id'] ?? null)) {
                $path = 'appearance/'.basename($media['id']);
                $disk = Storage::disk('local');
                if ($disk->exists($path) && $disk->size($path) <= self::IMAGE_MAX_BYTES) {
                    $company = (clone $company)->forceFill(['logo_mime' => $media['mime'], 'logo_data' => base64_encode((string) $disk->get($path))]);
                }
            }
        } catch (Throwable) {
            // Keep the PDF logo.
        }

        return $company;
    }

    /**
     * Embeds images the CRM keeps (/content-images/…) as data URIs and keeps inline PNG, JPEG and GIF
     * images. Other images become their alt text, since the PDF can't fetch them, and videos a link.
     */
    private static function printableHtml(string $html): string
    {
        if (trim($html) === '' || ! preg_match('/<(img|iframe)\b/i', $html)) {
            return $html;
        }
        $document = new DOMDocument('1.0', 'UTF-8');
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML('<?xml encoding="UTF-8"?><!DOCTYPE html><html><body><div id="pdf-root">'.$html.'</div></body></html>', LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        $root = $document->getElementById('pdf-root');
        if (! $root instanceof DOMElement) {
            return '';
        }
        foreach (iterator_to_array($root->getElementsByTagName('iframe')) as $video) {
            $src = $video->getAttribute('src');
            // The page a player shows, which opens in any browser.
            $address = preg_match('#^https://(?:www\.)?youtube(?:-nocookie)?\.com/embed/([\w-]{6,20})#', $src, $match) ? 'https://www.youtube.com/watch?v='.$match[1]
                : (preg_match('#^https://player\.vimeo\.com/video/(\d+)#', $src, $match) ? 'https://vimeo.com/'.$match[1] : $src);
            $link = $document->createElement('a');
            $link->setAttribute('href', $address);
            $link->appendChild($document->createTextNode('Video: '.$address));
            $video->parentNode?->replaceChild($link, $video);
        }
        $gd = function_exists('imagecreatefrompng');
        foreach (iterator_to_array($root->getElementsByTagName('img')) as $image) {
            $src = trim($image->getAttribute('src'));
            $embedded = null;
            if (preg_match('#\Adata:image/(png|jpeg|gif);base64,#', $src, $match)) {
                $embedded = $gd || $match[1] === 'jpeg' ? $src : null;
            } elseif (preg_match('#\A/content-images/([A-Za-z0-9]{40})\z#', $src, $match)) {
                $embedded = self::contentImage($match[1], $gd);
            }
            if ($embedded !== null) {
                $image->setAttribute('src', $embedded);

                continue;
            }
            $alt = trim($image->getAttribute('alt'));
            $image->parentNode?->replaceChild($document->createTextNode($alt !== '' ? '['.$alt.']' : ''), $image);
        }
        $out = '';
        foreach ($root->childNodes as $child) {
            $out .= $document->saveHTML($child);
        }

        return $out;
    }

    private static function contentImage(string $hash, bool $gd): ?string
    {
        $image = ContentImage::query()->where('hash', $hash)->first();
        $types = $gd ? ['image/png', 'image/jpeg', 'image/gif'] : ['image/jpeg'];
        if ($image === null || ! in_array($image->mime, $types, true) || $image->size > self::IMAGE_MAX_BYTES) {
            return null;
        }
        $bytes = Storage::disk('local')->get($image->storagePath());

        return is_string($bytes) && $bytes !== '' ? 'data:'.$image->mime.';base64,'.base64_encode($bytes) : null;
    }
}
