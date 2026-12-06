<?php

namespace App\Console\Commands;

use App\Models\CrmNotification;
use App\Models\ProjectActivity;
use App\Models\Task;
use Carbon\CarbonImmutable;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Creates the next copy of each repeating task that is due. Each task is handled in its own
 * locked transaction and its schedule moves forward in the same transaction, so a rerun or an
 * overlapping run never doubles a copy. A task that missed several cycles (the scheduler was off)
 * gets one copy, for the latest missed date, rather than a burst of old ones.
 */
#[Signature('crm:recurring-tasks')]
#[Description('Create the next copy of repeating tasks that are due')]
class CreateRecurringTasks extends Command
{
    public function handle(): int
    {
        $today = CarbonImmutable::today();
        $created = 0;
        // Tasks in Trash, or on a project in Trash, pause.
        $due = Task::query()->whereNotNull('repeat_every')->whereNotNull('next_repeat_on')
            ->where('next_repeat_on', '<', $today->addDay()->toDateString())
            ->where(fn ($scope) => $scope->whereNull('project_id')->orWhereHas('project'))
            ->pluck('id');

        foreach ($due as $id) {
            $created += DB::transaction(function () use ($id, $today): int {
                $task = Task::query()->lockForUpdate()->find($id);
                if ($task === null || ! $task->repeats() || $task->next_repeat_on === null || $task->next_repeat_on->gt($today)) {
                    return 0;
                }
                $on = $task->next_repeat_on;
                while ($task->repeatAfter($on)->lte($today)) {
                    $on = $task->repeatAfter($on);
                }
                $copy = $task->createRepeat($on);
                $count = $task->repeat_count + 1;
                $finished = $task->repeat_cycles !== null && $count >= $task->repeat_cycles;
                $task->forceFill(['repeat_count' => $count, 'next_repeat_on' => $finished ? null : $task->repeatAfter($on)->toDateString()])->save();
                ProjectActivity::record($copy->project_id, null, 'task.created', "repeated task {$copy->name}", $copy->id);
                CrmNotification::send($copy->assignees()->pluck('users.id'), null, 'task.assigned', "{$copy->name} is due again", 'Repeating task, due '.$on->format('M j, Y'), "/admin/tasks/{$copy->id}");

                return 1;
            }, 3);
        }
        $this->info("Created {$created} repeating task(s).");

        return self::SUCCESS;
    }
}
