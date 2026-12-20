<?php

namespace App\Support\Solar;

use App\Models\SolarAnalysis;
use App\Models\SolarEquipment;

/** Makes and saves an analysis: roof data from Google when asked for and available, then the calculation. */
final class SolarAnalyzer
{
    /**
     * @param  array<string, mixed>  $input  validated person, address, usage and equipment fields
     * @param  array<string, mixed>  $extra  lead_id, customer_account_id, created_by, status
     */
    public static function create(array $input, array $extra = []): SolarAnalysis
    {
        $settings = SolarSettings::read();
        $billCents = isset($input['average_monthly_bill']) && $input['average_monthly_bill'] !== null ? (int) round((float) $input['average_monthly_bill'] * 100) : null;
        $consumption = (float) ($input['annual_consumption_kwh'] ?? 0);
        if ($consumption <= 0 && $billCents) {
            $consumption = SolarCalculator::consumptionFromBill($settings, $billCents);
        }
        $panel = isset($input['panel_equipment_id']) ? SolarEquipment::query()->where('kind', 'panel')->find($input['panel_equipment_id']) : null;
        $panelWatts = (float) ($input['panel_watts'] ?? 0) ?: ((float) ($panel?->watts ?? 0) ?: (float) $settings['default_panel_watts']);
        $method = ($input['method'] ?? 'google_solar') === 'quick_estimate' ? 'quick_estimate' : 'google_solar';

        $point = null;
        $roof = null;
        if ($method === 'google_solar' && GoogleSolar::enabled()) {
            $point = GoogleSolar::geocode(implode(', ', array_filter([$input['address'] ?? '', $input['city'] ?? null, trim(($input['state'] ?? '').' '.($input['zip'] ?? ''))])));
            $roof = $point ? GoogleSolar::roof($point['lat'], $point['lng'], (string) $settings['required_quality']) : null;
        }
        $result = SolarCalculator::run($settings, [
            'consumption_kwh' => $consumption, 'panel_watts' => $panelWatts,
            'panel_price_cents' => $panel?->sale_price_cents, 'monthly_bill_cents' => $billCents,
        ], $roof);

        $analysis = new SolarAnalysis;
        $analysis->forceFill([
            'status' => $extra['status'] ?? 'draft',
            'method' => $method,
            'source' => $result['source'],
            'first_name' => $input['first_name'], 'last_name' => $input['last_name'] ?? null,
            'email' => $input['email'] ?? null, 'phone' => $input['phone'] ?? null,
            'address' => $input['address'], 'city' => $input['city'] ?? null, 'state' => $input['state'] ?? null, 'zip' => $input['zip'] ?? null,
            'latitude' => $point['lat'] ?? null, 'longitude' => $point['lng'] ?? null,
            'imagery_quality' => $roof['imagery_quality'] ?? null,
            'utility_id' => $input['utility_id'] ?? null,
            'panel_equipment_id' => $panel?->id,
            'inverter_equipment_id' => isset($input['inverter_equipment_id']) ? SolarEquipment::query()->where('kind', 'inverter')->whereKey($input['inverter_equipment_id'])->value('id') : null,
            'annual_consumption_kwh' => $consumption,
            'average_monthly_bill_cents' => $billCents,
            'lead_id' => $extra['lead_id'] ?? null,
            'customer_account_id' => $extra['customer_account_id'] ?? null,
            'created_by' => $extra['created_by'] ?? null,
        ] + array_diff_key($result, ['source' => true]))->save();

        return $analysis;
    }
}
