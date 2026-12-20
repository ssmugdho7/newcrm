<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CompanyProfile;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\SolarAnalysis;
use App\Models\SolarEquipment;
use App\Models\SolarProposal;
use App\Models\SolarUtility;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Solar\SolarAnalyzer;
use App\Support\Solar\SolarLeads;
use App\Support\Solar\SolarSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The public solar calculator (/forms/solar), the customer's report link, and the proposal link
 * where the customer accepts, declines or asks a question. Links use a 48-character random token.
 */
class SolarPublicController extends Controller
{
    public function calculator(): JsonResponse
    {
        $settings = $this->enabledSettings();

        return response()->json(['data' => [
            'company' => CompanyProfile::current()->name ?: config('app.name'),
            'default_state' => $settings['default_state'],
            'default_panel_watts' => $settings['default_panel_watts'],
            'utilities' => SolarUtility::query()->where('active', true)->orderBy('name')->get(['id', 'name'])->all(),
            'panels' => SolarEquipment::query()->where('kind', 'panel')->where('active', true)->whereNotNull('watts')->orderBy('watts')->get()
                ->map(fn (SolarEquipment $panel) => ['id' => $panel->id, 'label' => $panel->label(), 'watts' => $panel->watts])->all(),
        ]]);
    }

    public function estimate(Request $request): JsonResponse
    {
        $settings = $this->enabledSettings();
        $rules = SolarController::rules();
        foreach (['last_name', 'email', 'phone'] as $field) {
            $rules[$field][0] = 'required';
        }
        unset($rules['inverter_equipment_id']);
        $input = $request->validate($rules + ['company_website' => ['nullable', 'string', 'max:255']]);
        // Honeypot: people never see this field. Answer as if it worked, without saving anything.
        if (filled($input['company_website'] ?? null)) {
            return response()->json(['data' => ['token' => bin2hex(random_bytes(24))]], 201);
        }
        $digits = preg_replace('/\D/', '', (string) $input['phone']) ?? '';
        if (strlen($digits) === 11 && str_starts_with($digits, '1')) {
            $digits = substr($digits, 1);
        }
        if (strlen($digits) !== 10) {
            throw ValidationException::withMessages(['phone' => 'Enter a 10-digit phone number.']);
        }
        $input['phone'] = '+1 '.substr($digits, 0, 3).'-'.substr($digits, 3, 3).'-'.substr($digits, 6);
        $input['state'] = filled($input['state'] ?? null) ? $input['state'] : $settings['default_state'];
        unset($input['company_website']);

        $analysis = SolarAnalyzer::create($input, ['status' => 'draft']);
        // Someone already on file is not told so (that would show who is a customer); the estimate joins their record.
        $customer = User::query()->where('role', UserRole::Customer)->where('email', $input['email'])->whereNotNull('customer_account_id')->value('customer_account_id');
        $lead = $customer ? null : Lead::query()->where('email', $input['email'])->latest('id')->first();
        if ($customer) {
            $analysis->forceFill(['customer_account_id' => $customer])->save();
            CrmNotification::send($this->solarStaff(), null, 'lead.solar', 'Solar estimate from a customer', $analysis->name().' · '.SolarLeads::summary($analysis), "/admin/solar/{$analysis->id}");
        } elseif ($lead) {
            SolarLeads::attach($analysis, $lead);
        } elseif ($settings['public_create_lead']) {
            SolarLeads::create($analysis, null, 'Solar calculator');
        } else {
            CrmNotification::send($this->solarStaff(), null, 'lead.solar', 'New solar estimate', $analysis->name().' · '.SolarLeads::summary($analysis), "/admin/solar/{$analysis->id}");
        }

        return response()->json(['data' => ['token' => $analysis->public_token]], 201);
    }

    public function report(string $token): JsonResponse
    {
        $analysis = SolarAnalysis::query()->where('public_token', $token)->firstOrFail();

        return response()->json(['data' => $this->reportData($analysis)]);
    }

    public function proposal(string $token): JsonResponse
    {
        $proposal = SolarProposal::query()->with('analysis')->where('public_token', $token)->firstOrFail();

        return response()->json(['data' => $this->proposalData($proposal)]);
    }

    public function answer(Request $request, string $token): JsonResponse
    {
        $input = $request->validate([
            'decision' => ['required', Rule::in(['accept', 'decline'])],
            'name' => ['required_if:decision,accept', 'nullable', 'string', 'max:191'],
            'email' => ['required_if:decision,accept', 'nullable', 'email:rfc', 'max:191'],
            'phone' => ['nullable', 'string', 'max:60'],
        ]);
        if (filled($input['phone'] ?? null) && strlen(preg_replace('/\D/', '', (string) $input['phone']) ?? '') < 10) {
            throw ValidationException::withMessages(['phone' => 'Enter a 10-digit phone number, or leave it blank.']);
        }
        $proposal = DB::transaction(function () use ($request, $token, $input): SolarProposal {
            $proposal = SolarProposal::query()->where('public_token', $token)->lockForUpdate()->firstOrFail();
            abort_unless($proposal->isOpen(), 409, 'This proposal is no longer open. Contact us for a new one.');
            $accept = $input['decision'] === 'accept';
            $proposal->forceFill($accept ? [
                'status' => 'accepted', 'accepted_at' => now(), 'accepted_name' => trim((string) $input['name']), 'accepted_email' => $input['email'],
                'accepted_phone' => $input['phone'] ?? null, 'accepted_ip' => $request->ip(), 'accepted_user_agent' => Str::limit((string) $request->userAgent(), 250, ''),
            ] : ['status' => 'declined', 'declined_at' => now()])->save();

            return $proposal;
        });
        $proposal->load('analysis');
        CrmNotification::send($this->solarStaff($proposal->created_by), null, 'solar.proposal', 'Solar proposal '.$proposal->status,
            ($proposal->analysis?->name() ?? '').' '.$proposal->status.' the solar proposal.', '/admin/solar/'.$proposal->solar_analysis_id);

        return response()->json(['data' => $this->proposalData($proposal)]);
    }

    public function comment(Request $request, string $token): JsonResponse
    {
        $input = $request->validate(['name' => ['required', 'string', 'max:191'], 'email' => ['nullable', 'email:rfc', 'max:191'], 'body' => ['required', 'string', 'max:3000']]);
        $proposal = SolarProposal::query()->with('analysis')->where('public_token', $token)->firstOrFail();
        abort_if($proposal->comments()->where('created_at', '>=', now()->subDay())->whereNull('user_id')->count() >= 20, 429, 'Too many questions today. Call or email us instead.');
        $proposal->comments()->create(['author_name' => trim($input['name']), 'author_email' => $input['email'] ?? null, 'body' => trim($input['body'])]);
        CrmNotification::send($this->solarStaff($proposal->created_by), null, 'solar.proposal', 'Question on a solar proposal',
            Str::limit(trim($input['name']).': '.trim($input['body']), 200), '/admin/solar/'.$proposal->solar_analysis_id);

        return response()->json(['data' => $this->proposalData($proposal->fresh('analysis'))], 201);
    }

    /** @return array<string, mixed> */
    private function enabledSettings(): array
    {
        $settings = SolarSettings::read();
        abort_unless($settings['public_enabled'], 404);

        return $settings;
    }

    /** @return list<int> the proposal's maker (if still active) and everyone with the Solar grant */
    private function solarStaff(?int $maker = null): array
    {
        $ids = User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::SOLAR_MANAGE)))
            ->pluck('id')->map(fn ($id) => (int) $id)->all();

        return array_values(array_unique($maker ? [$maker, ...$ids] : $ids));
    }

    /** @return array<string, mixed> */
    private function reportData(SolarAnalysis $analysis): array
    {
        $company = CompanyProfile::current();
        $analysis->loadMissing(['panel', 'inverter', 'utility:id,name']);

        return [
            'company' => ['name' => $company->name ?: config('app.name'), 'phone' => $company->phone, 'email' => $company->email],
            'first_name' => $analysis->first_name,
            'address' => $analysis->fullAddress(),
            'source' => $analysis->source,
            'utility' => $analysis->utility?->name,
            'panel' => $analysis->panel?->label(),
            'inverter' => $analysis->inverter?->label(),
            'panel_watts' => $analysis->panel_watts,
            'panel_count' => $analysis->panel_count,
            'system_kw' => $analysis->system_kw,
            'annual_consumption_kwh' => $analysis->annual_consumption_kwh,
            'annual_production_kwh' => $analysis->annual_production_kwh,
            'offset_pct' => $analysis->offset_pct,
            'price_cents' => $analysis->price_cents,
            'year1_savings_cents' => $analysis->year1_savings_cents,
            'payback_years' => $analysis->payback_years,
            'lifetime_savings_cents' => $analysis->lifetime_savings_cents,
            'years' => (int) ($analysis->assumptions['financial_years'] ?? 25),
            'monthly' => $analysis->monthly,
            'finance' => $analysis->finance,
            'environment' => $analysis->environment,
            'created_at' => $analysis->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function proposalData(SolarProposal $proposal): array
    {
        abort_if($proposal->analysis === null, 404);

        return [
            'title' => $proposal->title,
            'status' => $proposal->status,
            'open' => $proposal->isOpen(),
            'expires_on' => $proposal->expires_on?->toDateString(),
            'accepted_name' => $proposal->accepted_name,
            'accepted_at' => $proposal->accepted_at?->toIso8601String(),
            'declined_at' => $proposal->declined_at?->toIso8601String(),
            'comments' => $proposal->comments()->get()->map(fn ($comment) => ['id' => $comment->id, 'author' => $comment->author_name, 'staff' => $comment->user_id !== null,
                'body' => $comment->body, 'created_at' => $comment->created_at?->toIso8601String()])->all(),
            'report' => $this->reportData($proposal->analysis),
        ];
    }
}
