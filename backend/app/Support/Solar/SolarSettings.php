<?php

namespace App\Support\Solar;

use App\Models\CrmSetting;

/**
 * Solar sizing, price, bill, finance and environment numbers, and the public calculator switches.
 * Stored in crm_settings under "solar". The defaults are the old CRM's Solar Pro settings.
 */
final class SolarSettings
{
    public const KEY = 'solar';

    /** @return array<string, array{0: string, 1: float, 2: float, 3: string}> name => [label, min, max, group] */
    public static function numbers(): array
    {
        return [
            'default_panel_watts' => ['Default panel size (W)', 100, 1000, 'sizing'],
            'daily_kwh_small' => ['Quick estimate: kWh per panel per day, under 420 W', 0.1, 5, 'sizing'],
            'daily_kwh_large' => ['Quick estimate: kWh per panel per day, 420 W and up', 0.1, 5, 'sizing'],
            'target_offset_pct' => ['Target share of the yearly use (%)', 10, 200, 'sizing'],
            'system_loss_pct' => ['System losses (%)', 0, 50, 'sizing'],
            'shading_loss_pct' => ['Shading losses (%)', 0, 50, 'sizing'],
            'production_multiplier_pct' => ['Production adjustment (%)', 50, 150, 'sizing'],
            'price_per_panel' => ['Price per panel ($), when the panel has no sale price', 0, 100000, 'price'],
            'price_per_watt' => ['Price per watt ($)', 0, 20, 'price'],
            'customer_charge' => ['Utility monthly customer charge ($)', 0, 500, 'bill'],
            'energy_rate' => ['Utility energy rate ($ per kWh)', 0, 5, 'bill'],
            'utility_escalation_pct' => ['Utility price rise per year (%)', 0, 20, 'projection'],
            'degradation_pct' => ['Panel output loss per year (%)', 0, 5, 'projection'],
            'financial_years' => ['Years of savings shown', 1, 40, 'projection'],
            'finance_apr_pct' => ['Loan APR (%)', 0, 40, 'finance'],
            'finance_term_years' => ['Loan term (years)', 1, 40, 'finance'],
            'finance_down_payment' => ['Down payment ($)', 0, 1000000, 'finance'],
            'co2_kg_per_kwh' => ['CO2 per kWh from the grid (kg)', 0, 5, 'environment'],
            'tree_kg_co2_year' => ['CO2 one tree takes in per year (kg)', 1, 1000, 'environment'],
            'car_co2_tons_year' => ['CO2 one car gives off per year (tons)', 0.1, 50, 'environment'],
        ];
    }

    /** @return array<string, mixed> */
    public static function defaults(): array
    {
        return [
            'default_panel_watts' => 440, 'daily_kwh_small' => 1.5, 'daily_kwh_large' => 1.65, 'target_offset_pct' => 100,
            'system_loss_pct' => 14, 'shading_loss_pct' => 0, 'production_multiplier_pct' => 100,
            'pricing_mode' => 'panel', 'price_per_panel' => 1800, 'price_per_watt' => 0,
            'customer_charge' => 15, 'energy_rate' => 0.16,
            'utility_escalation_pct' => 3, 'degradation_pct' => 0.5, 'financial_years' => 25,
            'finance_apr_pct' => 6.99, 'finance_term_years' => 25, 'finance_down_payment' => 0,
            'co2_kg_per_kwh' => 0.386, 'tree_kg_co2_year' => 22, 'car_co2_tons_year' => 4.6,
            'required_quality' => 'BASE', 'default_state' => 'FL',
            // The public calculator at /forms/solar, and whether each estimate there becomes a lead.
            'public_enabled' => false, 'public_create_lead' => true,
        ];
    }

    /** @return array<string, mixed> */
    public static function read(): array
    {
        $saved = (array) CrmSetting::read(self::KEY, []);
        $settings = self::defaults();
        foreach (self::numbers() as $name => [, $min, $max]) {
            if (isset($saved[$name]) && is_numeric($saved[$name])) {
                $settings[$name] = max($min, min($max, (float) $saved[$name]));
            }
        }
        if (in_array($saved['pricing_mode'] ?? null, ['panel', 'watt'], true)) {
            $settings['pricing_mode'] = $saved['pricing_mode'];
        }
        if (in_array($saved['required_quality'] ?? null, ['HIGH', 'MEDIUM', 'BASE'], true)) {
            $settings['required_quality'] = $saved['required_quality'];
        }
        if (is_string($saved['default_state'] ?? null) && preg_match('/^[A-Z]{2}$/', $saved['default_state'])) {
            $settings['default_state'] = $saved['default_state'];
        }
        foreach (['public_enabled', 'public_create_lead'] as $flag) {
            if (array_key_exists($flag, $saved)) {
                $settings[$flag] = (bool) $saved[$flag];
            }
        }

        return $settings;
    }

    /** @param array<string, mixed> $settings */
    public static function write(array $settings, ?int $by): void
    {
        CrmSetting::write(self::KEY, array_intersect_key($settings + self::read(), self::defaults()), $by);
    }

    /** Whether nobody has saved Solar settings by hand (the import may then fill them in). */
    public static function untouched(): bool
    {
        $saved = CrmSetting::query()->where('key', self::KEY)->first();

        return $saved === null || $saved->updated_by === null;
    }
}
