<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\AgreementTemplate;
use App\Models\Lead;
use App\Models\SolarAnalysis;
use App\Models\SolarProposal;
use App\Models\User;
use App\Notifications\SolarProposalMail;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\Solar\GoogleSolar;
use App\Support\Solar\SolarAnalyzer;
use App\Support\Solar\SolarContracts;
use App\Support\Solar\SolarLeads;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Solar analyses, proposals and contracts for staff with the solar.manage grant (administrators
 * always). Replaces the old CRM's Solar Pro add-on. Contracts also need sales.manage, since they
 * become ordinary contracts under Sales.
 */
class SolarController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $input = $request->validate(['q' => ['sometimes', 'nullable', 'string', 'max:100']]);
        $search = trim((string) ($input['q'] ?? ''));
        $page = SolarAnalysis::query()->with(['lead:id,name', 'customerAccount:id,name'])->withCount('proposals')
            ->when($search !== '', fn ($query) => $query->where(fn ($match) => $match
                ->where('first_name', 'like', "%{$search}%")->orWhere('last_name', 'like', "%{$search}%")
                ->orWhere('address', 'like', "%{$search}%")->orWhere('email', 'like', "%{$search}%")->orWhere('city', 'like', "%{$search}%")))
            ->latest('id')->paginate(25);

        return response()->json([
            'data' => $page->getCollection()->map(fn (SolarAnalysis $analysis) => $this->summary($analysis))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $input = $request->validate(self::rules() + ['lead_id' => ['nullable', 'integer']]);
        $lead = null;
        if (isset($input['lead_id'])) {
            $lead = Lead::query()->visibleTo($request->user())->find($input['lead_id']);
            if ($lead === null) {
                throw ValidationException::withMessages(['lead_id' => 'That lead was not found.']);
            }
        }
        $analysis = SolarAnalyzer::create($input, ['lead_id' => $lead?->id, 'created_by' => $request->user()->id, 'status' => $lead ? 'lead_created' : 'draft']);

        return response()->json(['data' => $this->detail($analysis->fresh())], 201);
    }

    public function show(int $analysis): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);

        return response()->json(['data' => $this->detail(SolarAnalysis::query()->findOrFail($analysis))]);
    }

    public function destroy(Request $request, int $analysis): Response
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $record = SolarAnalysis::query()->findOrFail($analysis);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this analysis.']);
        }
        // Its proposals go with it; contracts made from it stay under Sales.
        $record->delete();

        return response()->noContent();
    }

    /** Makes a lead from an analysis that has none (an analysis typed in by staff for a new person). */
    public function makeLead(Request $request, int $analysis): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $record = SolarAnalysis::query()->findOrFail($analysis);
        abort_if($record->lead_id !== null || $record->customer_account_id !== null, 409, 'This analysis already belongs to a lead or customer.');
        $lead = SolarLeads::create($record, $request->user()->id, 'Solar analysis by staff');

        return response()->json(['data' => $this->detail($record->fresh())], 201)->header('X-Lead-Id', (string) $lead->id);
    }

    /** A proposal for the analysis. An open one (draft or sent) is reused, as in the old CRM. */
    public function proposal(Request $request, int $analysis): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $record = SolarAnalysis::query()->findOrFail($analysis);
        $proposal = $record->proposals()->whereIn('status', ['draft', 'sent'])->latest('id')->first();
        if ($proposal === null) {
            $proposal = $record->proposals()->create([
                'title' => mb_substr(trim(($record->first_name ?: 'Customer').' Solar Proposal'), 0, 191),
                'status' => 'draft',
                'expires_on' => now('America/New_York')->addDays(SolarProposal::VALID_DAYS)->toDateString(),
                'created_by' => $request->user()->id,
            ]);
        }

        return response()->json(['data' => $this->detail($record->fresh())], 201);
    }

    public function sendProposal(Request $request, int $proposal): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $input = $request->validate(['email' => ['required', 'email:rfc', 'max:254'], 'message' => ['nullable', 'string', 'max:3000']]);
        $record = SolarProposal::query()->with('analysis')->findOrFail($proposal);
        abort_unless($record->isOpen(), 409, 'Only an open proposal can be sent. Make a new one from the analysis.');
        DB::transaction(function () use ($record, $input): void {
            $record->forceFill(['status' => 'sent', 'sent_at' => now(), 'sent_to' => $input['email'],
                'expires_on' => $record->expires_on !== null && ! BusinessDay::hasPassed($record->expires_on) ? $record->expires_on : now('America/New_York')->addDays(SolarProposal::VALID_DAYS)->toDateString()])->save();
            Notification::route('mail', [$input['email'] => $record->analysis?->name() ?: $input['email']])
                ->notify((new SolarProposalMail($record, $input['message'] ?? null))->locale(User::languageOfEmail($input['email'])));
        });

        return response()->json(['data' => $this->detail($record->analysis()->firstOrFail())]);
    }

    public function comment(Request $request, int $proposal): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        $input = $request->validate(['body' => ['required', 'string', 'max:3000']]);
        $record = SolarProposal::query()->findOrFail($proposal);
        $record->comments()->create(['user_id' => $request->user()->id, 'author_name' => $request->user()->name, 'body' => trim($input['body'])]);

        return response()->json(['data' => $this->detail($record->analysis()->firstOrFail())], 201);
    }

    /** A draft contract (Sales > Contracts) from a contract template, with the analysis's numbers filled in. */
    public function contract(Request $request, int $analysis): JsonResponse
    {
        Gate::authorize(Permissions::SOLAR_MANAGE);
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['template_id' => ['required', 'integer']]);
        $record = SolarAnalysis::query()->findOrFail($analysis);
        $template = AgreementTemplate::query()->where('kind', 'contract')->find($input['template_id']);
        if ($template === null) {
            throw ValidationException::withMessages(['template_id' => 'Choose a contract template.']);
        }
        $agreement = SolarContracts::create($record, $template, $request->user());

        return response()->json(['data' => ['id' => $agreement->id, 'analysis' => $this->detail($record->fresh())]], 201);
    }

    /** @return array<string, list<mixed>> */
    public static function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['nullable', 'string', 'max:100'],
            'email' => ['nullable', 'email:rfc', 'max:191'],
            'phone' => ['nullable', 'string', 'max:50'],
            'address' => ['required', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:100'],
            'state' => ['nullable', 'string', 'max:60'],
            'zip' => ['nullable', 'string', 'max:20'],
            'utility_id' => ['nullable', 'integer', Rule::exists('solar_utilities', 'id')->where('active', true)],
            'panel_equipment_id' => ['nullable', 'integer', Rule::exists('solar_equipment', 'id')->where('kind', 'panel')->where('active', true)],
            'inverter_equipment_id' => ['nullable', 'integer', Rule::exists('solar_equipment', 'id')->where('kind', 'inverter')->where('active', true)],
            'panel_watts' => ['nullable', 'numeric', 'min:100', 'max:1000'],
            'annual_consumption_kwh' => ['nullable', 'required_without:average_monthly_bill', 'numeric', 'min:100', 'max:1000000'],
            'average_monthly_bill' => ['nullable', 'required_without:annual_consumption_kwh', 'numeric', 'min:20', 'max:100000'],
            'method' => ['nullable', Rule::in(['google_solar', 'quick_estimate'])],
        ];
    }

    /** @return array<string, mixed> */
    private function summary(SolarAnalysis $analysis): array
    {
        return [
            'id' => $analysis->id,
            'name' => $analysis->name(),
            'address' => $analysis->fullAddress(),
            'status' => $analysis->status,
            'source' => $analysis->source,
            'system_kw' => $analysis->system_kw,
            'panel_count' => $analysis->panel_count,
            'price_cents' => $analysis->price_cents,
            'offset_pct' => $analysis->offset_pct,
            'lead' => $analysis->lead ? ['id' => $analysis->lead->id, 'name' => $analysis->lead->name] : null,
            'customer' => $analysis->customerAccount ? ['id' => $analysis->customerAccount->id, 'name' => $analysis->customerAccount->name] : null,
            'proposals' => (int) ($analysis->proposals_count ?? 0),
            'created_at' => $analysis->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function detail(SolarAnalysis $analysis): array
    {
        $analysis->load(['lead:id,name', 'customerAccount:id,name', 'utility:id,name', 'panel', 'inverter', 'creator:id,name', 'proposals.comments', 'contracts']);
        $base = rtrim((string) config('crm.frontend_url'), '/');

        return [
            ...$this->summary($analysis),
            'first_name' => $analysis->first_name, 'last_name' => $analysis->last_name,
            'email' => $analysis->email, 'phone' => $analysis->phone,
            'method' => $analysis->method,
            'imagery_quality' => $analysis->imagery_quality,
            'utility' => $analysis->utility?->name,
            'panel' => $analysis->panel?->label(),
            'inverter' => $analysis->inverter?->label(),
            'panel_watts' => $analysis->panel_watts,
            'annual_consumption_kwh' => $analysis->annual_consumption_kwh,
            'average_monthly_bill_cents' => $analysis->average_monthly_bill_cents,
            'annual_production_kwh' => $analysis->annual_production_kwh,
            'year1_savings_cents' => $analysis->year1_savings_cents,
            'payback_years' => $analysis->payback_years,
            'lifetime_savings_cents' => $analysis->lifetime_savings_cents,
            'monthly' => $analysis->monthly,
            'finance' => $analysis->finance,
            'environment' => $analysis->environment,
            'created_by' => $analysis->creator?->name,
            'report_url' => $base.'/solar/report/'.$analysis->public_token,
            'proposals_list' => $analysis->proposals->sortByDesc('id')->values()->map(fn (SolarProposal $proposal) => [
                'id' => $proposal->id, 'title' => $proposal->title, 'status' => $proposal->status, 'open' => $proposal->isOpen(),
                'expires_on' => $proposal->expires_on?->toDateString(), 'sent_at' => $proposal->sent_at?->toIso8601String(), 'sent_to' => $proposal->sent_to,
                'accepted_name' => $proposal->accepted_name, 'accepted_at' => $proposal->accepted_at?->toIso8601String(), 'declined_at' => $proposal->declined_at?->toIso8601String(),
                'url' => $base.$proposal->publicPath(),
                'comments' => $proposal->comments->map(fn ($comment) => ['id' => $comment->id, 'author' => $comment->author_name, 'staff' => $comment->user_id !== null,
                    'body' => $comment->body, 'created_at' => $comment->created_at?->toIso8601String()])->all(),
            ])->all(),
            'contracts' => $analysis->contracts->sortByDesc('id')->values()->map(fn (Agreement $agreement) => [
                'id' => $agreement->id, 'number' => $agreement->number(), 'title' => $agreement->title, 'status' => $agreement->status,
            ])->all(),
            'google_enabled' => GoogleSolar::enabled(),
            'can_make_contracts' => request()->user()?->hasPermission(Permissions::SALES_MANAGE) ?? false,
            'templates' => AgreementTemplate::query()->where('kind', 'contract')->orderBy('name')->get(['id', 'name'])->all(),
        ];
    }
}
