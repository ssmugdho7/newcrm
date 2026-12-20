<?php

namespace App\Support\Solar;

use App\Models\Agreement;
use App\Models\AgreementTemplate;
use App\Models\CompanyProfile;
use App\Models\SolarAnalysis;
use App\Models\User;
use App\Support\AgreementMerge;
use Carbon\CarbonImmutable;

/**
 * Solar contracts are ordinary contracts (Sales > Contracts), made from a contract template with the
 * analysis's numbers filled in. The field names are the old Solar Pro ones, so its templates work.
 * The old module's {solar_initial:…} boxes become {customer_initials}, filled in when the customer signs.
 */
final class SolarContracts
{
    /** @var array<string, string> field => label */
    public const FIELDS = [
        'customer_name' => 'Solar: customer name',
        'customer_first_name' => 'Solar: customer first name',
        'customer_last_name' => 'Solar: customer last name',
        'customer_email' => 'Solar: customer email',
        'customer_phone' => 'Solar: customer phone',
        'property_address' => 'Solar: property address',
        'company_address' => 'Our company address',
        'company_phone' => 'Our company phone',
        'company_email' => 'Our company email',
        'transaction_date' => 'Solar: contract date',
        'cancellation_deadline' => 'Solar: cancellation deadline (3 business days)',
        'system_price' => 'Solar: system price',
        'system_price_number' => 'Solar: system price (number only)',
        'price_per_watt' => 'Solar: price per watt',
        'panel_count' => 'Solar: number of panels',
        'panel_watts' => 'Solar: panel size (W)',
        'panel_brand' => 'Solar: panel make and model',
        'inverter_brand' => 'Solar: inverter make and model',
        'system_kw' => 'Solar: system size (kW)',
        'annual_production' => 'Solar: yearly production (kWh)',
        'solar_offset' => 'Solar: share of yearly use',
        'apr' => 'Solar: loan APR',
        'loan_term_months' => 'Solar: loan term (months)',
        'loan_payment' => 'Solar: monthly loan payment',
        'tax_credit_30' => 'Solar: 30% tax credit',
        'year1_savings' => 'Solar: first-year savings',
        'monthly_savings' => 'Solar: monthly savings with the loan',
        'annual_savings' => 'Solar: yearly savings',
    ];

    public static function create(SolarAnalysis $analysis, AgreementTemplate $template, User $by): Agreement
    {
        $content = self::fill((string) $template->content, $analysis, $template->content_format === 'html');
        $stored = AgreementMerge::content($content, $template->content_format === 'html' ? 'html' : 'text');
        $agreement = new Agreement;
        $agreement->forceFill($stored + [
            'kind' => 'contract',
            'title' => mb_substr(trim($analysis->name().' Solar Agreement'), 0, 180),
            'customer_account_id' => $analysis->customer_account_id,
            'lead_id' => $analysis->customer_account_id ? null : $analysis->lead_id,
            'solar_analysis_id' => $analysis->id,
            'value_cents' => $analysis->price_cents,
            'starts_on' => now('America/New_York')->toDateString(),
            'created_by' => $by->id,
            'status' => 'draft',
            'revision' => 1,
        ])->save();

        return $agreement;
    }

    /** Fills the Solar fields; other fields ({companyname}, custom fields…) are left for when the contract is sent. */
    public static function fill(string $content, SolarAnalysis $analysis, bool $html): string
    {
        $values = self::values($analysis);
        if ($html) {
            $values = array_map(fn (string $value): string => e($value), $values);
        }
        $content = (string) preg_replace('/\{solar_initial:[a-z0-9_]{1,60}\}/', '{customer_initials}', $content);

        return (string) preg_replace_callback('/\{([a-z0-9_]{1,40})\}/', fn (array $match): string => $values[$match[1]] ?? $match[0], $content);
    }

    /** @return array<string, string> */
    public static function values(SolarAnalysis $analysis): array
    {
        $company = CompanyProfile::current();
        $money = fn (int $cents): string => '$'.number_format($cents / 100, 2);
        $finance = (array) $analysis->finance;
        $today = CarbonImmutable::now('America/New_York');
        $deadline = $today;
        for ($added = 0; $added < 3;) {
            $deadline = $deadline->addDay();
            if (! $deadline->isWeekend()) {
                $added++;
            }
        }
        $watts = $analysis->panel_count * $analysis->panel_watts;

        return [
            'customer_name' => $analysis->name(),
            'customer_first_name' => (string) $analysis->first_name,
            'customer_last_name' => (string) $analysis->last_name,
            'customer_email' => (string) $analysis->email,
            'customer_phone' => (string) $analysis->phone,
            'property_address' => $analysis->fullAddress(),
            'company_address' => trim(str_replace("\n", ', ', (string) $company->address)),
            'company_phone' => (string) $company->phone,
            'company_email' => (string) $company->email,
            'transaction_date' => $today->format('m/d/Y'),
            'cancellation_deadline' => $deadline->format('m/d/Y'),
            'system_price' => $money($analysis->price_cents),
            'system_price_number' => number_format($analysis->price_cents / 100, 2, '.', ''),
            'price_per_watt' => $watts > 0 ? '$'.number_format($analysis->price_cents / 100 / $watts, 2) : '',
            'panel_count' => (string) $analysis->panel_count,
            'panel_watts' => rtrim(rtrim(number_format($analysis->panel_watts, 2, '.', ''), '0'), '.'),
            'panel_brand' => $analysis->panel?->label() ?? '',
            'inverter_brand' => $analysis->inverter?->label() ?? '',
            'system_kw' => number_format($analysis->system_kw, 2),
            'annual_production' => number_format($analysis->annual_production_kwh),
            'solar_offset' => number_format($analysis->offset_pct, 1).'%',
            'apr' => number_format((float) ($finance['apr_pct'] ?? 0), 2).'%',
            'loan_term_months' => (string) ($finance['term_months'] ?? ''),
            'loan_payment' => $money((int) ($finance['monthly_payment_cents'] ?? 0)),
            'tax_credit_30' => $money((int) ($finance['tax_credit_cents'] ?? 0)),
            'year1_savings' => $money($analysis->year1_savings_cents),
            'monthly_savings' => $money((int) ($finance['monthly_savings_cents'] ?? 0)),
            'annual_savings' => $money($analysis->year1_savings_cents),
        ];
    }
}
