<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\LeadStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\LeadResource;
use App\Models\Lead;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class DashboardController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);

        $query = Lead::query()->visibleTo($request->user());
        $totals = (clone $query)->selectRaw(
            'COUNT(*) as leads,
             SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as new_leads,
             SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as qualified_leads,
             SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as won_leads',
            [LeadStatus::New->value, LeadStatus::Qualified->value, LeadStatus::Won->value]
        )->first();

        $recent = $query->with('assignees:id,name')->latest('id')->limit(5)->get();

        return response()->json(['data' => [
            'metrics' => [
                'leads' => (int) $totals->leads,
                'new_leads' => (int) $totals->new_leads,
                'qualified_leads' => (int) $totals->qualified_leads,
                'won_leads' => (int) $totals->won_leads,
            ],
            'recent_leads' => LeadResource::collection($recent),
        ]]);
    }
}
