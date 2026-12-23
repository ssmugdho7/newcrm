<?php

namespace App\Support;

use App\Models\CompanyProfile;
use App\Models\CustomerAccount;
use App\Models\SalesPayment;
use App\Services\Appearance\AppearanceService;
use Illuminate\Support\Facades\App;
use Throwable;

/** The receipt for one payment, in the same look as the invoice PDF. */
final class ReceiptPdf
{
    private const METHODS = ['bank_transfer' => 'Bank transfer', 'card' => 'Card', 'check' => 'Check', 'cash' => 'Cash', 'square' => 'Square', 'other' => 'Other', 'credit' => 'Credit note'];

    public static function render(SalesPayment $payment): string
    {
        return SalesPdf::inLocale(CustomerAccount::languageOf($payment->document->customer_account_id), fn (): string => PdfLayout::current()->render(self::html($payment)));
    }

    public static function html(SalesPayment $payment): string
    {
        try {
            $brand = app(AppearanceService::class)->published();
        } catch (Throwable) {
            $brand = AppearanceService::DEFAULTS;
        }
        $layout = PdfLayout::current();
        $color = $layout->headingColor((string) ($brand['primary_color'] ?? ''));
        $invoice = $payment->document;
        $account = $invoice->customerAccount;
        $money = fn (int $cents): string => '$'.number_format($cents / 100, 2);
        $day = App::getLocale() === 'es' ? $payment->paid_on->locale('es')->translatedFormat('j M Y') : $payment->paid_on->format('M j, Y');
        $rows = array_filter([
            [__('Payment date'), $day], [__('Payment method'), __(self::METHODS[$payment->method] ?? 'Other')],
            filled($payment->reference) ? [__('Reference'), $payment->reference] : null,
            [__('For invoice'), $invoice->number()], [__('Invoice total'), $money($invoice->total_cents)], [__('Balance due'), $money($invoice->balanceCents())],
        ]);
        $table = implode('', array_map(fn (array $row): string => '<tr><th>'.e($row[0]).'</th><td>'.e($row[1]).'</td></tr>', $rows));

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'.e(__('Payment receipt')).'</title><style>
'.$layout->baseCss().'
.head { width: 100%; border-bottom: 3px solid '.$color.'; padding-bottom: 14px; margin-bottom: 24px; }
.head td { vertical-align: top; }
.brand { font-size: 20px; font-weight: bold; color: '.PdfLayout::inkFor($color).'; }
.logo { max-height: 64px; max-width: 220px; margin-bottom: 6px; }
.company { font-size: .9em; color: #4a5568; margin-top: 4px; }
.kind { text-align: right; font-size: 22px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }
.number { text-align: right; font-size: 12px; color: #4a5568; }
.label { font-size: .86em; text-transform: uppercase; letter-spacing: .6px; color: #4a5568; margin-bottom: 3px; }
.facts { width: 60%; margin-top: 20px; border-collapse: collapse; }
.facts th { text-align: left; font-weight: normal; color: #4a5568; padding: 6px 14px 6px 0; border-bottom: 1px solid #e2e8f0; }
.facts td { text-align: right; padding: 6px 0; border-bottom: 1px solid #e2e8f0; }
.amount { margin-top: 24px; padding: 14px 18px; background: '.$color.'; color: '.PdfLayout::textOn($color).'; font-size: 18px; font-weight: bold; width: 56%; }
</style></head><body>'.$layout->footerHtml().'
<table class="head"><tr><td>'.SalesPdf::companyBlock(CompanyProfile::current(), (string) ($brand['brand_name'] ?? 'Smart Choice')).'</td>
<td><div class="kind">'.e(__('Payment receipt')).'</div><div class="number">#'.$payment->id.'</div></td></tr></table>
<div class="label">'.e(__('Received from')).'</div><strong>'.e($account?->name ?? '').'</strong>'.(filled($account?->billing_address) ? '<br>'.nl2br(e($account->billing_address)) : '').'
<table class="facts">'.$table.'</table>
<div class="amount">'.e(__('Amount received')).': '.$money($payment->amount_cents).'</div>
</body></html>';
    }
}
