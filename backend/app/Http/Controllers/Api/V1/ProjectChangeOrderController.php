<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectChangeOrder;
use App\Support\Permissions;
use App\Support\ProjectCloseoutPdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Change orders on a project and the closeout PDF (legacy sc_admin_fixes permit controls page).
 * Staff who can see the project read them; project managers write them. Approved change orders
 * are fixed: they can only be voided.
 */
class ProjectChangeOrderController extends Controller
{
    public function index(Request $request, int $project): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        return response()->json($this->payload(Project::query()->forStaff($request->user())->findOrFail($project)));
    }

    public function store(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $input = $this->validated($request);
        $order = DB::transaction(function () use ($request, $record, $input): ProjectChangeOrder {
            Project::query()->whereKey($record->id)->lockForUpdate()->first();
            $order = new ProjectChangeOrder;
            $order->forceFill($this->values($input) + [
                'project_id' => $record->id, 'created_by' => $request->user()->id, 'status' => 'draft',
                'number' => (int) ProjectChangeOrder::query()->where('project_id', $record->id)->max('number') + 1,
            ])->save();

            return $order;
        });
        ProjectActivity::record($record->id, $request->user(), 'change_order.added', "Drafted change order {$order->label()}: {$order->title}");

        return response()->json($this->payload($record), 201);
    }

    public function update(Request $request, int $project, int $order): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $input = $this->validated($request, updating: true);
        DB::transaction(function () use ($record, $order, $input): void {
            $row = $this->locked($record, $order, (int) $input['revision']);
            if ($row->status !== 'draft') {
                throw ValidationException::withMessages(['status' => 'Only a draft change order can be edited. Void it and draft a new one instead.']);
            }
            $row->forceFill($this->values($input));
            $row->revision++;
            $row->save();
        });

        return response()->json($this->payload($record));
    }

    /** approve (needs the customer's approval reference) or void. */
    public function transition(Request $request, int $project, int $order): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $input = $request->validate([
            'action' => ['required', Rule::in(['approve', 'void'])],
            'approval_reference' => ['required_if:action,approve', 'nullable', 'string', 'max:120'],
            'revision' => ['required', 'integer'],
        ]);
        $row = DB::transaction(function () use ($request, $record, $order, $input): ProjectChangeOrder {
            $row = $this->locked($record, $order, (int) $input['revision']);
            if ($input['action'] === 'approve') {
                if ($row->status !== 'draft') {
                    throw ValidationException::withMessages(['action' => 'Only a draft change order can be approved.']);
                }
                $row->forceFill(['status' => 'approved', 'approval_reference' => trim($input['approval_reference']), 'approved_at' => now(), 'approved_by' => $request->user()->id]);
            } else {
                if ($row->status === 'void') {
                    throw ValidationException::withMessages(['action' => 'This change order is already void.']);
                }
                $row->status = 'void';
            }
            $row->revision++;
            $row->save();

            return $row;
        });
        $verb = $row->status === 'approved' ? "Approved change order {$row->label()} (reference {$row->approval_reference})" : "Voided change order {$row->label()}";
        ProjectActivity::record($record->id, $request->user(), 'change_order.'.$input['action'], $verb.": {$row->title}");

        return response()->json($this->payload($record));
    }

    public function destroy(Request $request, int $project, int $order): Response
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $row = ProjectChangeOrder::query()->where('project_id', $record->id)->findOrFail($order);
        if ($row->status !== 'draft') {
            throw ValidationException::withMessages(['confirmation' => 'Approved and void change orders stay on the record. Only a draft can be deleted.']);
        }
        $row->delete();
        ProjectActivity::record($record->id, $request->user(), 'change_order.removed', "Deleted draft change order {$row->label()}");

        return response()->noContent();
    }

    public function closeout(Request $request, int $project): Response
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = Project::query()->forStaff($request->user())->with('customerAccount')->findOrFail($project);

        return response(ProjectCloseoutPdf::render($record), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.ProjectCloseoutPdf::filename($record).'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function locked(Project $project, int $order, int $revision): ProjectChangeOrder
    {
        $row = ProjectChangeOrder::query()->where('project_id', $project->id)->lockForUpdate()->findOrFail($order);
        if ($row->revision !== $revision) {
            throw ValidationException::withMessages(['revision' => 'Someone else changed this change order. Reload to see their changes.']);
        }

        return $row;
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, bool $updating = false): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:10000'],
            'amount_cents' => ['required', 'integer', 'between:-100000000000,100000000000'],
            'schedule_days' => ['nullable', 'integer', 'between:-365,365'],
            'revision' => [$updating ? 'required' : 'prohibited', 'integer'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function values(array $input): array
    {
        return [
            'title' => trim($input['title']),
            'description' => isset($input['description']) ? trim($input['description']) ?: null : null,
            'amount_cents' => (int) $input['amount_cents'],
            'schedule_days' => isset($input['schedule_days']) ? (int) $input['schedule_days'] : null,
        ];
    }

    /** @return array<string, mixed> */
    private function payload(Project $project): array
    {
        $orders = ProjectChangeOrder::query()->where('project_id', $project->id)->with('approver:id,name')->orderBy('number')->get();

        return [
            'data' => $orders->map(fn (ProjectChangeOrder $o): array => [
                'id' => $o->id, 'number' => $o->number, 'label' => $o->label(), 'title' => $o->title, 'description' => $o->description,
                'amount_cents' => $o->amount_cents, 'schedule_days' => $o->schedule_days, 'status' => $o->status,
                'approval_reference' => $o->approval_reference, 'approved_at' => $o->approved_at?->toISOString(),
                'approved_by' => $o->approver?->name, 'revision' => $o->revision,
            ])->values(),
            'meta' => [
                'approved_cents' => (int) $orders->where('status', 'approved')->sum('amount_cents'),
                'approved_days' => (int) $orders->where('status', 'approved')->sum('schedule_days'),
                'draft_count' => $orders->where('status', 'draft')->count(),
            ],
        ];
    }
}
