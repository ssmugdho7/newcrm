<?php

namespace App\Support;

use App\Models\CompanyProfile;
use App\Models\SalesDocument;
use App\Services\Appearance\AppearanceService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\App;
use Illuminate\Support\Str;
use Throwable;

/**
 * A printable PDF of an estimate, invoice or credit note, laid out like the legacy CRM's template:
 * company and document number, bill-to, dates, line items with taxes, totals, schedule and notes.
 * The HTML is built here from escaped values only; dompdf may not load remote files or run PHP.
 */
class SalesPdf
{
    private const TITLES = ['estimate' => 'Estimate', 'invoice' => 'Invoice', 'credit_note' => 'Credit note'];

    public static function filename(SalesDocument $document): string
    {
        $name = Str::slug(self::TITLES[$document->kind].' '.$document->number(), '-');

        return ($name !== '' ? $name : 'document').'.pdf';
    }

    /** In English or Spanish: labels, dates and page numbers follow the locale (see backend/lang/es.json). */
    public static function render(SalesDocument $document, string $locale = 'en'): string
    {
        return self::inLocale($locale, fn (): string => PdfLayout::current()->render(self::html($document)));
    }

    /**
     * Runs the callback with the app (and Carbon) in that locale, then puts it back.
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public static function inLocale(string $locale, callable $callback): mixed
    {
        $previous = App::getLocale();
        App::setLocale($locale === 'es' ? 'es' : 'en');
        try {
            return $callback();
        } finally {
            App::setLocale($previous);
        }
    }

    public static function html(SalesDocument $document): string
    {
        try {
            $brand = app(AppearanceService::class)->published();
        } catch (Throwable) {
            $brand = AppearanceService::DEFAULTS;
        }
        $layout = PdfLayout::current();
        $color = $layout->headingColor((string) ($brand['primary_color'] ?? ''));
        $onColor = PdfLayout::textOn($color);
        $money = fn (int $cents): string => ($cents < 0 ? '−' : '').'$'.number_format(abs($cents) / 100, 2);
        $spanish = App::getLocale() === 'es';
        $day = fn ($date): string => $date ? ($spanish ? $date->locale('es')->translatedFormat('j M Y') : $date->format('M j, Y')) : '';
        $account = $document->customerAccount;
        $title = __(self::TITLES[$document->kind]);

        $facts = [];
        if ($document->issue_date) {
            $facts[] = [__($document->kind === 'estimate' ? 'Estimate date' : 'Date'), $day($document->issue_date)];
        }
        if ($document->due_date && $document->kind !== 'credit_note') {
            $facts[] = [__($document->kind === 'invoice' ? 'Due date' : 'Valid until'), $day($document->due_date)];
        }
        if (filled($document->reference)) {
            $facts[] = [__('Reference'), $document->reference];
        }
        if ($document->saleAgent) {
            $facts[] = [__('Sale agent'), $document->saleAgent->name];
        }
        $status = $document->status === 'void' ? 'Void' : ($document->kind === 'invoice' ? ['paid' => 'Paid', 'partial' => 'Partly paid', 'overdue' => 'Overdue', 'unpaid' => 'Unpaid'][$document->paymentStatus()] ?? null : null);
        if ($status && ($layout->showStatus() || $document->status === 'void')) {
            $facts[] = [__('Status'), __($status)];
        }

        $rows = '';
        foreach (array_values($document->items ?? []) as $index => $item) {
            $taxes = implode(', ', array_map(fn (array $tax): string => $tax['name'].' '.rtrim(rtrim(number_format($tax['rate_milli'] / 1000, 3, '.', ''), '0'), '.').'%', $item['taxes'] ?? []));
            $optional = ($item['optional'] ?? false) ? '<div class="muted">'.e(__(SalesDocument::leftOut($item) ? 'Optional, not in the total' : 'Optional')).'</div>' : '';
            $details = filled($item['details'] ?? null) ? '<div class="details">'.nl2br(e($item['details'])).'</div>' : '';
            $rows .= '<tr><td class="n">'.($index + 1).'</td><td>'.e($item['description']).$details.$optional.($taxes !== '' ? '<div class="muted">'.e($taxes).'</div>' : '').'</td>'
                .'<td class="r">'.e(rtrim(rtrim(number_format((float) $item['quantity'], 2, '.', ''), '0'), '.').(filled($item['unit'] ?? null) ? ' '.$item['unit'] : '')).'</td>'
                .'<td class="r">'.$money((int) $item['unit_cents']).'</td><td class="r">'.$money(SalesDocument::lineCents($item)).'</td></tr>';
        }

        $totals = [[__('Subtotal'), $money($document->subtotal_cents)]];
        if ($document->discount_cents > 0) {
            $totals[] = [$document->discount_percent_bp ? __('Discount').' ('.rtrim(rtrim(number_format($document->discount_percent_bp / 100, 2), '0'), '.').'%)' : __('Discount'), '−'.$money($document->discount_cents)];
        }
        foreach ($document->taxBreakdown() as $tax) {
            $totals[] = [$tax['name'].' ('.rtrim(rtrim(number_format($tax['rate_milli'] / 1000, 3, '.', ''), '0'), '.').'%)', $money($tax['cents'])];
        }
        if ($document->adjustment_cents !== 0) {
            $totals[] = [__('Adjustment'), ($document->adjustment_cents < 0 ? '−' : '').$money(abs($document->adjustment_cents))];
        }
        $totals[] = [__('Total'), $money($document->total_cents), 'grand'];
        if ($document->kind === 'invoice' && $document->status === 'published') {
            if ($document->paid_cents > 0) {
                $totals[] = [__('Paid'), '−'.$money($document->paid_cents)];
            }
            $totals[] = [__('Amount due'), $money($document->balanceCents()), 'grand'];
            $now = $document->dueNowCents();
            if ($now > 0 && $now < $document->balanceCents()) {
                $totals[] = [__('Due now'), $money($now)];
            }
        }
        if ($document->kind === 'credit_note' && $document->status === 'published') {
            $totals[] = [__('Credit left'), $money(max(0, $document->total_cents - $document->paid_cents))];
        }

        $schedule = '';
        if ($document->kind !== 'credit_note' && $document->schedule) {
            $schedule = '<h3>'.e(__('Payment schedule')).'</h3><table class="items"><thead><tr><th>'.e(__('Instalment')).'</th><th>'.e(__('Due')).'</th><th class="r">'.e(__('Amount')).'</th></tr></thead><tbody>';
            foreach ($document->installments() as $step) {
                $due = $step['due_date'] ? $day(CarbonImmutable::parse($step['due_date'])) : ($step['due_days'] !== null ? __(':days days after issue', ['days' => $step['due_days']]) : __('No date set'));
                $schedule .= '<tr><td>'.e($step['label']).($step['percent_bp'] !== null ? ' ('.($step['percent_bp'] / 100).'%)' : '').'</td><td>'.e($due).'</td><td class="r">'.$money($step['amount_cents']).'</td></tr>';
            }
            $schedule .= '</tbody></table>';
        }

        $billTo = '<strong>'.e($account?->name ?? '').'</strong>';
        $address = $document->billing_address ?: $account?->billing_address;
        if (filled($address)) {
            $billTo .= '<br>'.nl2br(e($address));
        }
        if (filled($account?->phone)) {
            $billTo .= '<br>'.e($account->phone);
        }
        $factRows = implode('', array_map(fn (array $fact): string => '<tr><th>'.e($fact[0]).'</th><td>'.e($fact[1]).'</td></tr>', $facts));
        $totalRows = implode('', array_map(fn (array $row): string => '<tr'.(($row[2] ?? '') === 'grand' ? ' class="grand"' : '').'><th>'.e($row[0]).'</th><td>'.e($row[1]).'</td></tr>', $totals));
        $company = CompanyProfile::current();
        $from = self::companyBlock($company, (string) ($brand['brand_name'] ?? 'Smart Choice'));
        $notes = filled($document->notes) ? '<h3>'.e(__('Notes')).'</h3><p>'.nl2br(e($document->notes)).'</p>' : '';
        if (filled($document->terms)) {
            $notes .= '<h3>'.e(__('Terms and conditions')).'</h3><p>'.nl2br(e($document->terms)).'</p>';
        }
        if (filled($document->shipping_address)) {
            $billTo .= '<div class="label" style="margin-top:10px">'.e(__('Ship to')).'</div>'.nl2br(e($document->shipping_address));
        }
        if ($document->answer === 'accepted' && $document->signer_name !== null) {
            $notes .= '<h3>'.e(__('Accepted')).'</h3><p>'.e($document->signer_name).($document->answered_at ? ' · '.$day($document->answered_at->setTimezone('America/New_York')) : '').'</p>'
                .($document->signature !== null ? '<img src="'.e($document->signature).'" alt="" style="max-height:70px;max-width:240px">' : '');
        }
        $void = $document->status === 'void' ? '<div class="void">'.e(__('VOID')).'</div>' : '';

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'.e($title.' '.$document->number()).'</title><style>
'.$layout->baseCss().'
.head { width: 100%; border-bottom: 3px solid '.$color.'; padding-bottom: 14px; margin-bottom: 18px; }
.head td { vertical-align: top; }
.brand { font-size: 20px; font-weight: bold; color: '.PdfLayout::inkFor($color).'; }
.logo { max-height: 64px; max-width: 220px; margin-bottom: 6px; }
.company { font-size: .9em; color: #4a5568; margin-top: 4px; }
.kind { text-align: right; font-size: 22px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }
.number { text-align: right; font-size: 12px; color: #4a5568; }
.meta { width: 100%; margin-bottom: 20px; }
.meta td { vertical-align: top; width: 50%; }
.label { font-size: .86em; text-transform: uppercase; letter-spacing: .6px; color: #4a5568; margin-bottom: 3px; }
.facts { margin-left: auto; border-collapse: collapse; }
.facts th { text-align: left; font-weight: normal; color: #4a5568; padding: 2px 14px 2px 0; }
.facts td { text-align: right; padding: 2px 0; }
h2 { font-size: 14px; margin: 0 0 12px; }
h3 { font-size: 11px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .6px; color: #4a5568; }
.items { width: 100%; border-collapse: collapse; }
.items th { background: '.$color.'; color: '.$onColor.'; text-align: left; padding: 6px 8px; font-size: .9em; }
.items td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
.items .r, .items th.r { text-align: right; white-space: nowrap; }
.items .n { width: 18px; color: #4a5568; }
.details { color: #2d3748; font-size: .92em; margin-top: 2px; }
.muted { color: #4a5568; font-size: .86em; margin-top: 2px; }
.totals { width: 46%; margin: 12px 0 0 auto; border-collapse: collapse; }
.totals th { text-align: left; font-weight: normal; padding: 4px 8px; }
.totals td { text-align: right; padding: 4px 8px; white-space: nowrap; }
.totals .grand th, .totals .grand td { font-weight: bold; border-top: 1px solid #16243a; }
.void { position: fixed; top: 300px; left: 120px; font-size: 110px; color: rgba(200, 30, 30, .15); transform: rotate(-25deg); }
</style></head><body>'.$layout->footerHtml().$void.'
<table class="head"><tr><td>'.$from.'</td>
<td><div class="kind">'.e($title).'</div><div class="number">'.e($document->number()).'</div></td></tr></table>
<table class="meta"><tr><td><div class="label">'.e(__($document->kind === 'estimate' ? 'Prepared for' : 'Bill to')).'</div>'.$billTo.'</td>
<td><table class="facts">'.$factRows.'</table></td></tr></table>
<h2>'.e($document->title).'</h2>
<table class="items"><thead><tr><th>#</th><th>'.e(__('Item')).'</th><th class="r">'.e(__('Qty')).'</th><th class="r">'.e(__('Rate')).'</th><th class="r">'.e(__('Amount')).'</th></tr></thead><tbody>'.$rows.'</tbody></table>
<table class="totals">'.$totalRows.'</table>
'.$schedule.$notes.'
</body></html>';
    }

    /** Logo (or the business name in brand colour) and the business details under it, all escaped. */
    public static function companyBlock(CompanyProfile $company, string $fallbackName): string
    {
        $name = $company->name ?: $fallbackName;
        $logo = $company->logoDataUri();
        // dompdf decodes PNG through GD; without it, print the name instead of failing the whole PDF.
        if ($logo !== null && $company->logo_mime === 'image/png' && ! function_exists('imagecreatefrompng')) {
            $logo = null;
        }
        $html = $logo !== null
            ? '<img class="logo" src="'.e($logo).'" alt="'.e($name).'"><div><strong>'.e($name).'</strong></div>'
            : '<div class="brand">'.e($name).'</div>';
        $lines = array_filter([
            filled($company->address) ? nl2br(e($company->address)) : null,
            implode(' · ', array_map('e', array_filter([$company->phone, $company->email]))),
            filled($company->website) ? e($company->website) : null,
            filled($company->tax_id) ? e(__('Tax ID')).' '.e($company->tax_id) : null,
        ]);

        return $html.($lines ? '<div class="company">'.implode('<br>', $lines).'</div>' : '');
    }
}
