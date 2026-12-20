<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SolarEquipment;
use App\Models\SolarUtility;
use App\Support\Permissions;
use App\Support\Solar\GoogleSolar;
use App\Support\Solar\SolarSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Solar settings, the equipment list and the utility list (solar.manage). */
class SolarSettingsController extends Controller
{
    public function show(): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);

        return response()->json(['data' => $this->present()]);
    }

    public function update(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $rules = [
            'pricing_mode' => ['required', Rule::in(['panel', 'watt'])],
            'required_quality' => ['required', Rule::in(['HIGH', 'MEDIUM', 'BASE'])],
            'default_state' => ['required', 'string', 'regex:/^[A-Z]{2}$/'],
            'public_enabled' => ['required', 'boolean'],
            'public_create_lead' => ['required', 'boolean'],
        ];
        foreach (SolarSettings::numbers() as $name => [, $min, $max]) {
            $rules[$name] = ['required', 'numeric', "min:{$min}", "max:{$max}"];
        }
        $input = $request->validate($rules, ['default_state.regex' => 'Use the two-letter state code, such as FL.']);
        if ($input['pricing_mode'] === 'watt' && (float) $input['price_per_watt'] <= 0) {
            throw ValidationException::withMessages(['price_per_watt' => 'Set a price per watt, or price by panel.']);
        }
        SolarSettings::write($input, $request->user()->id);

        return response()->json(['data' => $this->present()]);
    }

    public function storeEquipment(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $equipment = new SolarEquipment($this->equipmentInput($request));
        $equipment->save();

        return response()->json(['data' => $this->present()], 201);
    }

    public function updateEquipment(Request $request, int $equipment): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        SolarEquipment::query()->findOrFail($equipment)->fill($this->equipmentInput($request))->save();

        return response()->json(['data' => $this->present()]);
    }

    public function destroyEquipment(Request $request, int $equipment): Response
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $this->confirm($request);
        // Analyses keep their numbers; they just lose the link to the part.
        SolarEquipment::query()->findOrFail($equipment)->delete();

        return response()->noContent();
    }

    public function storeUtility(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        (new SolarUtility($this->utilityInput($request)))->save();

        return response()->json(['data' => $this->present()], 201);
    }

    public function updateUtility(Request $request, int $utility): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        SolarUtility::query()->findOrFail($utility)->fill($this->utilityInput($request))->save();

        return response()->json(['data' => $this->present()]);
    }

    public function destroyUtility(Request $request, int $utility): Response
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $this->confirm($request);
        SolarUtility::query()->findOrFail($utility)->delete();

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function equipmentInput(Request $request): array
    {
        $input = $request->validate([
            'kind' => ['required', Rule::in(SolarEquipment::KINDS)],
            'manufacturer' => ['required', 'string', 'max:120'],
            'model' => ['required', 'string', 'max:191'],
            'watts' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'warranty_years' => ['nullable', 'integer', 'min:0', 'max:60'],
            'cost' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'sale_price' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'active' => ['sometimes', 'boolean'],
        ]);
        $cents = fn ($value): ?int => $value === null || $value === '' ? null : (int) round((float) $value * 100);

        return [
            'kind' => $input['kind'], 'manufacturer' => trim($input['manufacturer']), 'model' => trim($input['model']),
            'watts' => $input['watts'] ?? null, 'warranty_years' => $input['warranty_years'] ?? null,
            'cost_cents' => $cents($input['cost'] ?? null), 'sale_price_cents' => $cents($input['sale_price'] ?? null),
            'active' => (bool) ($input['active'] ?? true),
        ];
    }

    /** @return array<string, mixed> */
    private function utilityInput(Request $request): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            'short_name' => ['nullable', 'string', 'max:80'],
            'service_area' => ['nullable', 'string', 'max:191'],
            'website' => ['nullable', 'url:https,http', 'max:191'],
            'active' => ['sometimes', 'boolean'],
        ]);

        return ['name' => trim($input['name']), 'short_name' => $input['short_name'] ?? null, 'service_area' => $input['service_area'] ?? null,
            'website' => $input['website'] ?? null, 'active' => (bool) ($input['active'] ?? true)];
    }

    private function confirm(Request $request): void
    {
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete it.']);
        }
    }

    /** @return array<string, mixed> */
    private function present(): array
    {
        $numbers = [];
        foreach (SolarSettings::numbers() as $name => [$label, $min, $max, $group]) {
            $numbers[] = ['name' => $name, 'label' => $label, 'min' => $min, 'max' => $max, 'group' => $group];
        }

        return [
            'settings' => SolarSettings::read(),
            'numbers' => $numbers,
            'google_enabled' => GoogleSolar::enabled(),
            'calculator_url' => rtrim((string) config('crm.frontend_url'), '/').'/forms/solar',
            'equipment' => SolarEquipment::query()->orderBy('kind')->orderBy('manufacturer')->orderBy('model')->get()->map(fn (SolarEquipment $item) => [
                'id' => $item->id, 'kind' => $item->kind, 'manufacturer' => $item->manufacturer, 'model' => $item->model, 'label' => $item->label(),
                'watts' => $item->watts, 'warranty_years' => $item->warranty_years,
                'cost' => $item->cost_cents === null ? null : $item->cost_cents / 100, 'sale_price' => $item->sale_price_cents === null ? null : $item->sale_price_cents / 100,
                'active' => $item->active,
            ])->all(),
            'utilities' => SolarUtility::query()->orderBy('name')->get()->map(fn (SolarUtility $item) => [
                'id' => $item->id, 'name' => $item->name, 'short_name' => $item->short_name, 'service_area' => $item->service_area, 'website' => $item->website, 'active' => $item->active,
            ])->all(),
        ];
    }
}
