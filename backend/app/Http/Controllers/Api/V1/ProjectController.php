<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\ProjectResource;
use App\Models\Project;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Gate;

class ProjectController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize('viewAny', Project::class);
        $request->validate(['page' => ['sometimes', 'integer', 'min:1']]);

        return ProjectResource::collection(Project::query()
            ->forCustomer($request->user())
            ->withProgress()
            ->latest('updated_at')
            ->latest('id')
            ->paginate(24));
    }

    public function show(Request $request, int $project): ProjectResource
    {
        Gate::authorize('viewAny', Project::class);
        $request->validate(['page' => ['sometimes', 'integer', 'min:1']]);
        $record = Project::query()->forCustomer($request->user())->withProgress()->findOrFail($project);
        $tasks = $record->tasks()->where('client_visible', true)->orderBy('id')->paginate(25);
        $record->setRelation('tasks', $tasks->getCollection());

        return (new ProjectResource($record))->additional(['task_meta' => [
            'current_page' => $tasks->currentPage(),
            'last_page' => $tasks->lastPage(),
        ]]);
    }
}
