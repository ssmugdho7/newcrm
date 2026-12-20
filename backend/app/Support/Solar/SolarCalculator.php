<?php

namespace App\Support\Solar;

/**
 * Sizes a system and works out its price, bills and savings, with the old CRM's Solar Pro formulas
 * (libraries/Solar_pro_calculator.php):
 *
 * - With Google Solar roof data, each panel layout's yearly output is scaled to the chosen panel size
 *   and the losses, and the layout closest to the target share of the yearly use is chosen.
 * - Without it (no key, no data, or a quick estimate), each panel makes a set number of kWh a day.
 * - Price is per watt (when chosen and set) or per panel (the panel's sale price, else the setting).
 * - Bills use fixed Florida monthly shares of production and use, a monthly customer charge and an
 *   energy rate. Extra production earns nothing (the old module never read its net-metering flag).
 * - Savings rise with utility prices and fall with panel wear; payback is when they add up to the price.
 */
final class SolarCalculator
{
    /** Share of the year's production in each month, January first. */
    public const PRODUCTION_SHARE = [0.066, 0.071, 0.086, 0.092, 0.101, 0.099, 0.096, 0.091, 0.084, 0.080, 0.068, 0.066];

    /** Share of the year's electricity use in each month. */
    public const USE_SHARE = [0.074, 0.067, 0.071, 0.076, 0.088, 0.102, 0.108, 0.106, 0.095, 0.082, 0.066, 0.065];

    /**
     * @param  array<string, mixed>  $settings  SolarSettings::read()
     * @param  array{consumption_kwh: float, panel_watts?: float|null, panel_price_cents?: int|null, monthly_bill_cents?: int|null}  $input
     * @param  array{panel_capacity_watts: float, configs: list<array{panels: int, yearly_dc_kwh: float}>}|null  $roof  Google Solar data, or null
     * @return array<string, mixed>
     */
    public static function run(array $settings, array $input, ?array $roof): array
    {
        $consumption = max(1.0, (float) $input['consumption_kwh']);
        $panelWatts = (float) ($input['panel_watts'] ?? 0) > 0 ? (float) $input['panel_watts'] : (float) $settings['default_panel_watts'];
        $target = (float) $settings['target_offset_pct'] / 100;
        $multiplier = (float) $settings['production_multiplier_pct'] / 100;
        $shading = (float) $settings['shading_loss_pct'] / 100;
        $lossFactor = 1 - min(0.8, ((float) $settings['system_loss_pct'] + (float) $settings['shading_loss_pct']) / 100);
        $wanted = $consumption * $target;

        $panels = 0;
        $production = 0.0;
        $source = 'estimate';
        if ($roof !== null && $roof['configs'] !== [] && (float) $roof['panel_capacity_watts'] > 0) {
            $best = null;
            foreach ($roof['configs'] as $config) {
                $output = (float) $config['yearly_dc_kwh'] * $panelWatts / (float) $roof['panel_capacity_watts'] * $lossFactor * $multiplier;
                if ($best === null || abs($output - $wanted) < abs($best[1] - $wanted)) {
                    $best = [(int) $config['panels'], $output];
                }
            }
            [$panels, $production] = $best;
            $source = 'google_solar';
        }
        if ($panels < 1) {
            $daily = $panelWatts >= 420 ? (float) $settings['daily_kwh_large'] : (float) $settings['daily_kwh_small'];
            $perPanel = max(0.01, $daily * 365 * (1 - $shading) * $multiplier);
            $panels = max(1, (int) ceil($wanted / $perPanel));
            $production = $panels * $perPanel;
            $source = 'estimate';
        }

        $watts = $panels * $panelWatts;
        $priceCents = $settings['pricing_mode'] === 'watt' && (float) $settings['price_per_watt'] > 0
            ? (int) round($watts * (float) $settings['price_per_watt'] * 100)
            : $panels * ((int) ($input['panel_price_cents'] ?? 0) > 0 ? (int) $input['panel_price_cents'] : (int) round((float) $settings['price_per_panel'] * 100));

        $bill = fn (float $kwh): float => (float) $settings['customer_charge'] + max(0.0, $kwh) * (float) $settings['energy_rate'];
        $monthly = [];
        $year1 = 0.0;
        $withTotal = 0.0;
        foreach (self::PRODUCTION_SHARE as $index => $share) {
            $made = $production * $share;
            $used = $consumption * self::USE_SHARE[$index];
            $without = $bill($used);
            $with = $bill($used - $made);
            $saved = max(0.0, $without - $with);
            $year1 += $saved;
            $withTotal += $with;
            $monthly[] = [
                'month' => $index + 1, 'production_kwh' => round($made, 2), 'consumption_kwh' => round($used, 2),
                'bill_without_cents' => (int) round($without * 100), 'bill_with_cents' => (int) round($with * 100), 'savings_cents' => (int) round($saved * 100),
            ];
        }

        $price = $priceCents / 100;
        $years = max(1, (int) $settings['financial_years']);
        $growth = (1 + (float) $settings['utility_escalation_pct'] / 100) * (1 - (float) $settings['degradation_pct'] / 100);
        $total = 0.0;
        $payback = null;
        for ($year = 1; $year <= $years; $year++) {
            $saving = $year1 * $growth ** ($year - 1);
            if ($payback === null && $saving > 0 && $total + $saving >= $price) {
                $payback = round($year - 1 + ($price - $total) / $saving, 2);
            }
            $total += $saving;
        }

        return [
            'source' => $source,
            'panel_watts' => $panelWatts,
            'panel_count' => $panels,
            'system_kw' => round($watts / 1000, 3),
            'annual_production_kwh' => round($production, 2),
            'offset_pct' => round($production / $consumption * 100, 2),
            'price_cents' => $priceCents,
            'year1_savings_cents' => (int) round($year1 * 100),
            'payback_years' => $payback,
            'lifetime_savings_cents' => (int) round(($total - $price) * 100),
            'monthly' => $monthly,
            ...self::summaries($settings, $priceCents, $production, (int) round($year1 * 100), (int) round($withTotal * 100), $input['monthly_bill_cents'] ?? null),
            'assumptions' => array_intersect_key($settings, SolarSettings::numbers()) + ['pricing_mode' => $settings['pricing_mode']],
        ];
    }

    /**
     * The loan and environment summaries: an amortised loan at the set APR and term, the bill before
     * (the customer's average bill, else first-year savings / 12 + the customer charge) and after.
     *
     * @return array{finance: array<string, int|float>, environment: array<string, int|float>}
     */
    public static function summaries(array $settings, int $priceCents, float $productionKwh, int $year1Cents, int $withBillsCents, ?int $monthlyBillCents): array
    {
        $loan = max(0.0, $priceCents / 100 - (float) $settings['finance_down_payment']);
        $months = max(1, (int) round((float) $settings['finance_term_years'] * 12));
        $rate = (float) $settings['finance_apr_pct'] / 100 / 12;
        $payment = $rate > 0 ? $loan * $rate / (1 - (1 + $rate) ** -$months) : $loan / $months;
        $before = (int) $monthlyBillCents > 0 ? (int) $monthlyBillCents / 100 : $year1Cents / 100 / 12 + (float) $settings['customer_charge'];
        $after = $withBillsCents / 100 / 12;
        $co2 = $productionKwh * (float) $settings['co2_kg_per_kwh'];

        return [
            'finance' => [
                'apr_pct' => (float) $settings['finance_apr_pct'], 'term_months' => $months, 'down_payment_cents' => (int) round((float) $settings['finance_down_payment'] * 100),
                'monthly_payment_cents' => (int) round($payment * 100), 'bill_before_cents' => (int) round($before * 100),
                'bill_after_cents' => (int) round($after * 100),
                'monthly_savings_cents' => (int) round(($before - ($payment + $after)) * 100),
                'tax_credit_cents' => (int) round($priceCents * 0.30),
            ],
            'environment' => [
                'co2_kg' => (int) round($co2),
                'trees' => (int) round($co2 / max(0.01, (float) $settings['tree_kg_co2_year'])),
                'cars' => round($co2 / 1000 / max(0.01, (float) $settings['car_co2_tons_year']), 1),
            ],
        ];
    }

    /** Yearly use from an average monthly bill, when the yearly kWh isn't known. */
    public static function consumptionFromBill(array $settings, int $billCents): float
    {
        $rate = max(0.01, (float) $settings['energy_rate']);

        return round(max(0.0, $billCents / 100 - (float) $settings['customer_charge']) / $rate * 12, 2);
    }
}
