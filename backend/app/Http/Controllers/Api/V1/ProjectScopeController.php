<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\Task;
use App\Support\Permissions;
use App\Support\ProjectScope;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/** The execution schedule read from a project's scope of work, and turning it into tasks. */
class ProjectScopeController extends Controller
{
    public function show(Request $request, int $project): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);

        return response()->json(['data' => ProjectScope::schedule($record)]);
    }

    public function convert(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $lock = Cache::lock("project-scope-{$record->id}", 30);
        if (! $lock->get()) {
            throw ValidationException::withMessages(['scope' => 'Another scope conversion is running. Please try again.']);
        }

        try {
            $result = DB::transaction(function () use ($request, $record): array {
                $record = Project::query()->lockForUpdate()->findOrFail($record->id);
                [, $text] = ProjectScope::source($record);
                $parsed = ProjectScope::parse($text);
                if ($parsed['entries'] === []) {
                    throw ValidationException::withMessages(['scope' => 'No "Day 1:" or "Step 1:" headings were found in the scope of work or summary.']);
                }
                if ($parsed['error'] !== null) {
                    throw ValidationException::withMessages(['scope' => $parsed['error']]);
                }
                if ($record->starts_on === null) {
                    throw ValidationException::withMessages(['scope' => 'Add a start date to the project first. Day 1 is the start date.']);
                }
                $start = CarbonImmutable::parse($record->starts_on);
                // Removed tasks still count, so deleting a day's task doesn't bring it back on the next run.
                $existing = $record->tasks()->withTrashed()->get(['id', 'name', 'status', 'scope_key']);
                $created = 0;
                foreach ($parsed['entries'] as $entry) {
                    if (ProjectScope::match($existing, $entry) !== null) {
                        continue;
                    }
                    $task = new Task([
                        'name' => $entry['name'],
                        'description' => trim("Day {$entry['day']}: {$entry['title']}\n\n{$entry['details']}"),
                        'status' => 'not_started',
                        'due_on' => ProjectScope::dateFor($start, $entry['day']),
                        'client_visible' => false,
                    ]);
                    $task->forceFill(['project_id' => $record->id, 'created_by' => $request->user()->id, 'scope_key' => $entry['key']])->save();
                    $created++;
                }
                $skipped = count($parsed['entries']) - $created;
                if ($created > 0) {
                    ProjectActivity::record($record->id, $request->user(), 'scope.converted',
                        'created '.$created.' '.($created === 1 ? 'task' : 'tasks').' from the scope of work');
                }

                return ['created' => $created, 'skipped' => $skipped, 'schedule' => ProjectScope::schedule($record)];
            });
        } finally {
            $lock->release();
        }

        return response()->json(['data' => $result]);
    }
}
