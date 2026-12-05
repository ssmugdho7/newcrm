<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/** A support department. Its members see and work its tickets and hear about new ones. */
class SupportDepartment extends Model
{
    protected $fillable = ['name', 'email', 'hidden_from_customers'];

    protected function casts(): array
    {
        return ['hidden_from_customers' => 'boolean'];
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class)->orderBy('name');
    }

    public function tickets(): HasMany
    {
        return $this->hasMany(SupportTicket::class);
    }

    /** @return list<int> */
    public static function idsFor(User $user): array
    {
        return DB::table('support_department_user')->where('user_id', $user->id)->pluck('support_department_id')->map(fn ($id) => (int) $id)->all();
    }
}
