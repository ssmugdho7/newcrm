<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A building permit on a project and how far its inspections have got. */
class ProjectPermit extends Model
{
    /** Stage key => label, in order (legacy permit_controls.php). */
    public const STAGES = [
        'planned' => 'Notice of commencement',
        'plan_review' => 'Plan review',
        'issued' => 'Permit issued',
        'rough' => 'Rough inspections',
        'final_passed' => 'Final inspection passed',
    ];

    public const FINISH_BLOCKED = 'Record a passed final inspection for each required permit before finishing this project.';

    protected function casts(): array
    {
        return ['applied_on' => 'date', 'issued_on' => 'date', 'expires_on' => 'date', 'final_passed_on' => 'date', 'revision' => 'integer'];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** Whether a project that needs a permit may be finished: it has permits and every one passed final inspection. */
    public static function allowFinish(Project $project): bool
    {
        $permits = self::query()->where('project_id', $project->id);

        return $permits->clone()->exists() && ! $permits->clone()->where('stage', '!=', 'final_passed')->exists();
    }
}
