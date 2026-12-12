<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Database\Factories\LeadFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Auth;

#[Fillable(['name', 'email', 'phone', 'status', 'source', 'company', 'title', 'website', 'address', 'city', 'state', 'zip',
    'country', 'description', 'value_cents', 'tags', 'is_public', 'last_contacted_at'])]
class Lead extends Model
{
    /** @use HasFactory<LeadFactory> */
    use HasCrmTrash;

    use HasFactory;

    /** History: who added the lead and every status change. Imports from the legacy CRM write rows directly and add none. */
    protected static function booted(): void
    {
        static::created(function (self $lead): void {
            $by = Auth::user();
            $source = LeadSource::query()->where('key', $lead->source)->value('name') ?? $lead->source;
            RecordActivity::record('lead', $lead->id, 'created', $by ? 'Created the lead' : "Lead came in from {$source}", $by, $by ? null : RecordActivity::AUTOMATIC);
        });
        static::updated(function (self $lead): void {
            if ($lead->wasChanged('status')) {
                $names = LeadStatus::query()->whereIn('key', [$lead->getOriginal('status'), $lead->status])->pluck('name', 'key');
                $from = $names[$lead->getOriginal('status')] ?? $lead->getOriginal('status');
                RecordActivity::record('lead', $lead->id, 'status', "Changed the status from {$from} to ".($names[$lead->status] ?? $lead->status));
            }
        });
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'tags' => 'array',
            'custom_fields' => 'array',
            'is_public' => 'boolean',
            'value_cents' => 'integer',
            'last_contacted_at' => 'datetime',
        ];
    }

    /** @return BelongsToMany<User, $this> */
    public function assignees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'lead_assignments');
    }

    public function notes(): HasMany
    {
        return $this->hasMany(LeadNote::class);
    }

    public function statusRecord(): BelongsTo
    {
        return $this->belongsTo(LeadStatus::class, 'status', 'key');
    }

    public function sourceRecord(): BelongsTo
    {
        return $this->belongsTo(LeadSource::class, 'source', 'key');
    }

    /** @param Builder<Lead> $query */
    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        if ($user->hasPermission(Permissions::LEADS_VIEW_ALL)) {
            return;
        }

        if (! $user->isStaff()) {
            $query->whereRaw('1 = 0');

            return;
        }

        $query->where(fn (Builder $scope) => $scope
            ->where('created_by', $user->id)
            ->orWhere('is_public', true)
            ->orWhereHas('assignees', fn (Builder $staff) => $staff->whereKey($user->id)));
    }
}
