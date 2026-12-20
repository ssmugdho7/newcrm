<?php

namespace App\Support\Solar;

use App\Enums\UserRole;
use App\Http\Controllers\Api\V1\LeadCatalogController;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadSource;
use App\Models\LeadStatus;
use App\Models\SolarAnalysis;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Leads made from solar analyses, with the old module's lead source "Solar Portal". */
final class SolarLeads
{
    public const SOURCE_NAME = 'Solar Portal';

    public static function sourceKey(): string
    {
        $key = LeadSource::query()->whereRaw('lower(name) = ?', [Str::lower(self::SOURCE_NAME)])->value('key');
        if ($key === null) {
            $key = LeadCatalogController::uniqueKey(LeadSource::class, self::SOURCE_NAME);
            (new LeadSource)->forceFill(['key' => $key, 'name' => self::SOURCE_NAME, 'position' => (int) LeadSource::query()->max('position') + 1])->save();
        }

        return $key;
    }

    /** A new lead for the analysis (status: the first in the list), linked to it. Lead managers hear about it. */
    public static function create(SolarAnalysis $analysis, ?int $createdBy, string $via): Lead
    {
        $lead = DB::transaction(function () use ($analysis, $createdBy): Lead {
            $lead = new Lead([
                'name' => Str::limit($analysis->name() ?: 'Solar lead', 255, ''),
                'email' => $analysis->email, 'phone' => $analysis->phone,
                'address' => $analysis->address, 'city' => $analysis->city, 'state' => $analysis->state, 'zip' => $analysis->zip,
                'description' => self::summary($analysis),
                'status' => LeadStatus::query()->orderBy('position')->orderBy('id')->value('key') ?? 'new',
                'source' => self::sourceKey(),
                'value_cents' => $analysis->price_cents,
            ]);
            $lead->created_by = $createdBy ?? self::owner();
            $lead->save();
            $analysis->forceFill(['lead_id' => $lead->id, 'status' => 'lead_created'])->save();

            return $lead;
        });
        TelegramAlerts::lead($lead, $via);
        CrmNotification::send(self::managers(), null, 'lead.solar', 'New solar lead', $lead->name.' · '.self::summary($analysis), "/admin/leads/{$lead->id}");

        return $lead;
    }

    /** Someone who already is a lead: the analysis joins that lead, with a note, instead of a second lead. */
    public static function attach(SolarAnalysis $analysis, Lead $lead): void
    {
        $analysis->forceFill(['lead_id' => $lead->id, 'status' => 'lead_created'])->save();
        $lead->notes()->create(['body' => Str::limit('Asked for a solar estimate again: '.self::summary($analysis).'. Address: '.$analysis->fullAddress(), 5000)]);
        $lead->touch();
        CrmNotification::send(self::managers(), null, 'lead.solar', 'Returning solar lead', $lead->name.' · '.self::summary($analysis), "/admin/leads/{$lead->id}");
    }

    public static function summary(SolarAnalysis $analysis): string
    {
        return 'Solar opportunity: '.number_format($analysis->system_kw, 2).' kW / '.$analysis->panel_count.' panels, $'.number_format($analysis->price_cents / 100);
    }

    private static function owner(): int
    {
        return (int) User::query()->where('role', UserRole::Admin)->whereNull('disabled_at')->orderBy('id')->value('id');
    }

    /** @return list<int> */
    private static function managers(): array
    {
        return User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::LEADS_VIEW_ALL)))
            ->pluck('id')->map(fn ($id) => (int) $id)->all();
    }
}
