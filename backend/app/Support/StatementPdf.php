<?php

namespace App\Support;

use App\Models\CompanyProfile;
use App\Models\CustomerAccount;
use App\Services\Appearance\AppearanceService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\App;
use Illuminate\Support\Str;
use Throwable;

/** A customer's account statement as a PDF, in the same look as the invoice. */
final class StatementPdf
{
    public static function filename(CustomerAccount $account): string
    {
        return Str::slug('statement '.$account->name).'.pdf';
    }

    /** In the customer's language. */
    public static function render(CustomerAccount $account, CarbonImmutable $from, CarbonImmutable $to): string
    {
        return SalesPdf::inLocale(CustomerAccount::languageOf($account->id), fn (): string => PdfLayout::current()->render(self::html($account, AccountStatement::build($account, $from, $to))));
    }

    /** @param array<string, mixed> $statement */
    public static function html(CustomerAccount $account, array $statement): string
    {
        try {
            $brand = app(AppearanceService::class)->published();
        } catch (Throwable) {
            $brand = AppearanceService::DEFAULTS;
        }
        $layout = PdfLayout::current();
        $color = $layout->headingColor((string) ($brand['primary_color'] ?? ''));
        $money = fn (int $cents): string => ($cents < 0 ? '-' : '').'$'.number_format(abs($cents) / 100, 2);
        $day = function (string $value): string {
            $date = CarbonImmutable::parse($value);

            return App::getLocale() === 'es' ? $date->locale('es')->translatedFormat('j M Y') : $date->format('M j, Y');
        };
        $lines = '<tr><td>'.e($day($statement['from'])).'</td><td>'.e(__('Balance carried in')).'</td><td></td><td></td><td class="num">'.$money($statement['opening_balance_cents']).'</td></tr>';
        foreach ($statement['lines'] as $line) {
            $owed = $line['amount_cents'] > 0;
            $lines .= '<tr><td>'.e($day($line['date'])).'</td><td>'.e($line['description']).'</td><td class="num">'.($owed ? $money($line['amount_cents']) : '').'</td><td class="num">'.($owed ? '' : $money(-$line['amount_cents'])).'</td><td class="num">'.$money($line['balance_cents']).'</td></tr>';
        }
        $sums = array_filter([
            [__('Balance on :date', ['date' => $day($statement['from'])]), $statement['opening_balance_cents']],
            [__('Invoiced'), $statement['invoiced_cents']], [__('Paid'), $statement['paid_cents']],
            $statement['credited_cents'] > 0 ? [__('Credit notes'), $statement['credited_cents']] : null,
        ]);
        $summary = implode('', array_map(fn (array $row): string => '<tr><th>'.e($row[0]).'</th><td>'.$money($row[1]).'</td></tr>', $sums));
        $aging = '';
        if (array_sum($statement['aging']) > 0) {
            $labels = ['current' => __('Not due yet'), 'days_30' => __('1 to 30 days late'), 'days_60' => __('31 to 60 days late'), 'older' => __('Over 60 days late')];
            $aging = '<h2>'.e(__('What is still open today')).'</h2><table class="aging"><tr>'.implode('', array_map(fn (string $label): string => '<th>'.e($label).'</th>', $labels)).'</tr><tr>'
                .implode('', array_map(fn (string $key): string => '<td>'.$money($statement['aging'][$key]).'</td>', array_keys($labels))).'</tr></table>';
        }

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'.e(__('Account statement')).'</title><style>
'.$layout->baseCss().'
.head { width: 100%; border-bottom: 3px solid '.$color.'; padding-bottom: 14px; margin-bottom: 20px; }
.head td, .top td { vertical-align: top; }
.brand { font-size: 20px; font-weight: bold; color: '.PdfLayout::inkFor($color).'; }
.logo { max-height: 64px; max-width: 220px; margin-bottom: 6px; }
.company { font-size: .9em; color: #4a5568; margin-top: 4px; }
.kind { text-align: right; font-size: 20px; font-weight: bold; }
.number { text-align: right; color: #4a5568; }
.label { font-size: .86em; color: #4a5568; margin-bottom: 3px; }
.top { width: 100%; margin-bottom: 18px; }
.sums { width: 100%; border-collapse: collapse; }
.sums th { text-align: left; font-weight: normal; color: #4a5568; padding: 4px 0; }
.sums td { text-align: right; padding: 4px 0; }
.sums .due th, .sums .due td { border-top: 1px solid #cbd5e0; font-weight: bold; color: #16243a; padding-top: 7px; }
.lines, .aging { width: 100%; border-collapse: collapse; }
.lines th { background: '.$color.'; color: '.PdfLayout::textOn($color).'; text-align: left; padding: 7px 8px; }
.lines td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; }
.lines .num { text-align: right; white-space: nowrap; }
h2 { font-size: 1.15em; margin: 22px 0 8px; }
.aging th, .aging td { width: 25%; border: 1px solid #e2e8f0; padding: 7px 8px; text-align: right; }
.aging th { color: #4a5568; font-weight: normal; }
</style></head><body>'.$layout->footerHtml().'
<table class="head"><tr><td>'.SalesPdf::companyBlock(CompanyProfile::current(), (string) ($brand['brand_name'] ?? 'Smart Choice')).'</td>
<td><div class="kind">'.e(__('Account statement')).'</div><div class="number">'.e($day($statement['from']).' – '.$day($statement['to'])).'</div></td></tr></table>
<table class="top"><tr><td style="width:50%"><div class="label">'.e(__('To')).'</div><strong>'.e($account->name).'</strong>'.(filled($account->billing_address) ? '<br>'.nl2br(e($account->billing_address)) : '').'</td>
<td style="width:50%"><table class="sums">'.$summary.'<tr class="due"><th>'.e(__('Balance due on :date', ['date' => $day($statement['to'])])).'</th><td>'.$money($statement['balance_due_cents']).'</td></tr></table></td></tr></table>
<table class="lines"><thead><tr><th>'.e(__('Date')).'</th><th>'.e(__('Details')).'</th><th class="num">'.e(__('Amount')).'</th><th class="num">'.e(__('Payments')).'</th><th class="num">'.e(__('Balance')).'</th></tr></thead><tbody>'.$lines.'</tbody></table>'.$aging.'
</body></html>';
    }
}
