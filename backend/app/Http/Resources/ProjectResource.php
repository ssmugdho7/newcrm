<?php

namespace App\Http\Resources;

use App\Models\Project;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Project */
class ProjectResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'status' => $this->status,
            'summary' => $this->summary,
            'starts_on' => $this->starts_on?->toDateString(),
            'deadline_on' => $this->deadline_on?->toDateString(),
            'percent' => $this->progressPercent(),
            'tasks' => $this->whenLoaded('tasks', fn () => $this->tasks->map(fn ($task) => [
                'id' => $task->id,
                'name' => $task->name,
                'status' => $task->status,
                'due_on' => $task->due_on?->toDateString(),
            ])),
            'updated_at' => $this->updated_at->toISOString(),
        ];
    }
}
