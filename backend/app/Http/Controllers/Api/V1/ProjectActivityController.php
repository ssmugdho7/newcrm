<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Support\Phrases;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ProjectActivityController extends Controller
{
    public function index(Request $request, int $project): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['page' => ['sometimes', 'integer', 'min:1'], 'limit' => ['sometimes', 'integer', 'between:5,100']]);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $page = ProjectActivity::query()->where('project_id', $record->id)->with(['user:id,name', 'task:id,name'])->latest('created_at')->latest('id')->paginate((int) ($input['limit'] ?? 25));

        return response()->json([
            'data' => collect($page->items())->map(fn (ProjectActivity $activity): array => [
                'id' => $activity->id,
                'action' => $activity->action,
                'summary' => Phrases::history($activity->summary),
                'user' => $activity->user?->name,
                'task' => $activity->task ? ['id' => $activity->task->id, 'name' => $activity->task->name] : null,
                'created_at' => $activity->created_at->toISOString(),
            ]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }
}
