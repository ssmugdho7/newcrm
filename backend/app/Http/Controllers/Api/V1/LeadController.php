<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\LeadSource;
use App\Enums\LeadStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\LeadResource;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class LeadController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize('viewAny', Lead::class);

        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:150'],
            'status' => ['nullable', Rule::enum(LeadStatus::class)],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);

        $query = Lead::query()->visibleTo($request->user())->with('assignees:id,name');

        if (! empty($input['status'])) {
            $query->where('status', $input['status']);
        }

        if (($input['q'] ?? '') !== '') {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $search) => $search
                ->whereLike('name', $match)
                ->orWhereLike('email', $match)
                ->orWhereLike('phone', $match));
        }

        return LeadResource::collection($query->latest('id')->paginate(15)->withQueryString());
    }

    public function store(Request $request): LeadResource
    {
        Gate::authorize('create', Lead::class);

        $input = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'status' => ['required', Rule::enum(LeadStatus::class)],
            'source' => ['required', Rule::enum(LeadSource::class)],
            'assignee_ids' => ['sometimes', 'array', 'list', 'max:30'],
            'assignee_ids.*' => ['bail', 'required', 'integer', 'distinct', Rule::exists('users', 'id')
                ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
        ]);

        $lead = DB::transaction(function () use ($input, $request) {
            $lead = new Lead(Arr::only($input, ['name', 'email', 'phone', 'status', 'source']));
            $lead->created_by = $request->user()->id;
            $lead->save();
            $lead->assignees()->attach($input['assignee_ids'] ?? []);

            return $lead;
        });
        CrmNotification::send($input['assignee_ids'] ?? [], $request->user(), 'lead.assigned',
            "{$request->user()->name} assigned you a lead", $lead->name, "/admin/leads/{$lead->id}");

        return new LeadResource($lead->load('assignees:id,name'));
    }

    public function show(Request $request, int $lead): LeadResource
    {
        Gate::authorize('viewAny', Lead::class);

        return new LeadResource(Lead::query()->visibleTo($request->user())->with('assignees:id,name')->findOrFail($lead));
    }

    public function update(Request $request, int $lead): LeadResource
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        Gate::authorize('update', $record);

        $input = $request->validate([
            'status' => ['required', Rule::enum(LeadStatus::class)],
        ]);

        $record->update($input);

        return new LeadResource($record->load('assignees:id,name'));
    }

    public function destroy(Request $request, int $lead): Response
    {
        Gate::authorize(Permissions::LEADS_DELETE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);

        DB::transaction(function () use ($request, $lead): void {
            $record = Lead::query()->lockForUpdate()->findOrFail($lead);
            $record->moveToTrash($request->user());
        });

        return response()->noContent();
    }
}
