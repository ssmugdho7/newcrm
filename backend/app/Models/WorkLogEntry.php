<?php

namespace App\Models;

use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['worked_on', 'title', 'description', 'minutes', 'category'])]
class WorkLogEntry extends Model
{
    /** The legacy categories (smart_daily_productivity). */
    public const CATEGORIES = [
        'project_task' => 'Project task', 'contract_task' => 'Contract task', 'client_task' => 'Client task',
        'research' => 'Research', 'client_ticket' => 'Client ticket', 'other' => 'Other work',
    ];

    protected function casts(): array
    {
        return ['worked_on' => 'date:Y-m-d', 'minutes' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Whoever may read everyone's log: administrators and people who manage the team. */
    public static function seesEveryone(User $user): bool
    {
        return $user->hasPermission(Permissions::HR_MANAGE);
    }

    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        if (! self::seesEveryone($user)) {
            $query->where('user_id', $user->id);
        }
    }

    public function canChange(User $user): bool
    {
        return $this->user_id === $user->id || $user->isAdmin();
    }
}
