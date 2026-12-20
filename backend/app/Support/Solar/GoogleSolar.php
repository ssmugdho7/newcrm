<?php

namespace App\Support\Solar;

use App\Support\Integrations\Integrations;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Google roof data for an address: the Geocoding API finds the point, then the Solar API's
 * buildingInsights:findClosest gives the panel layouts the roof can hold and their yearly output.
 * Any failure (no key, unknown address, no imagery) answers null, and the caller falls back to
 * the quick estimate. Keys are never logged or returned.
 */
final class GoogleSolar
{
    public static function enabled(): bool
    {
        return (string) Integrations::value('services.google_solar.key') !== '';
    }

    /** @return array{lat: float, lng: float}|null */
    public static function geocode(string $address): ?array
    {
        $key = (string) (Integrations::value('services.google_solar.geocoding_key') ?: Integrations::value('services.google_solar.key'));
        if ($key === '' || trim($address) === '') {
            return null;
        }
        try {
            $response = Http::timeout(10)->acceptJson()
                ->get(rtrim((string) config('services.google_solar.maps_base'), '/').'/maps/api/geocode/json', ['address' => $address, 'key' => $key]);
            $point = $response->successful() ? $response->json('results.0.geometry.location') : null;
            if (! is_array($point) || ! is_numeric($point['lat'] ?? null) || ! is_numeric($point['lng'] ?? null)) {
                return null;
            }

            return ['lat' => (float) $point['lat'], 'lng' => (float) $point['lng']];
        } catch (Throwable $error) {
            Log::warning('Solar: geocoding failed', ['error' => $error::class]);

            return null;
        }
    }

    /**
     * @return array{panel_capacity_watts: float, imagery_quality: ?string, configs: list<array{panels: int, yearly_dc_kwh: float}>}|null
     */
    public static function roof(float $lat, float $lng, string $quality = 'BASE'): ?array
    {
        if (! self::enabled()) {
            return null;
        }
        try {
            $response = Http::timeout(15)->acceptJson()->get(rtrim((string) config('services.google_solar.solar_base'), '/').'/v1/buildingInsights:findClosest', [
                'location.latitude' => $lat, 'location.longitude' => $lng, 'requiredQuality' => $quality, 'key' => (string) Integrations::value('services.google_solar.key'),
            ]);
            if (! $response->successful()) {
                Log::info('Solar: no roof data', ['status' => $response->status()]);

                return null;
            }
            $configs = [];
            foreach ((array) $response->json('solarPotential.solarPanelConfigs', []) as $config) {
                if (is_array($config) && (int) ($config['panelsCount'] ?? 0) > 0 && is_numeric($config['yearlyEnergyDcKwh'] ?? null)) {
                    $configs[] = ['panels' => (int) $config['panelsCount'], 'yearly_dc_kwh' => (float) $config['yearlyEnergyDcKwh']];
                }
            }
            $capacity = (float) $response->json('solarPotential.panelCapacityWatts', 0);
            if ($configs === [] || $capacity <= 0) {
                return null;
            }
            $imagery = $response->json('imageryQuality');

            return ['panel_capacity_watts' => $capacity, 'imagery_quality' => is_string($imagery) ? substr($imagery, 0, 20) : null, 'configs' => $configs];
        } catch (Throwable $error) {
            Log::warning('Solar: roof lookup failed', ['error' => $error::class]);

            return null;
        }
    }
}
