<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/** A staff conversation: two people (direct_key set) or a named group. Only its members can open it, administrators included. */
class ChatRoom extends Model
{
    protected $fillable = ['name', 'direct_key', 'created_by', 'last_message_at'];

    protected function casts(): array
    {
        return ['last_message_at' => 'datetime'];
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'chat_members')->withPivot('last_read_id')->withTimestamps();
    }

    public function messages(): HasMany
    {
        return $this->hasMany(ChatMessage::class);
    }

    public function scopeForUser(Builder $query, User $user): Builder
    {
        return $query->whereHas('members', fn (Builder $members) => $members->whereKey($user->id));
    }

    public function isDirect(): bool
    {
        return $this->direct_key !== null;
    }

    /** The group's creator, or an administrator who is in the group. */
    public function managedBy(User $user): bool
    {
        return ! $this->isDirect() && ($this->created_by === $user->id || $user->isAdmin());
    }

    public static function directKey(int $one, int $other): string
    {
        return min($one, $other).'-'.max($one, $other);
    }

    /** @return array<int, int> unread messages from other people, by room */
    public static function unreadFor(User $user): array
    {
        return DB::table('chat_members')
            ->join('chat_messages', 'chat_messages.chat_room_id', '=', 'chat_members.chat_room_id')
            ->where('chat_members.user_id', $user->id)
            ->whereColumn('chat_messages.id', '>', 'chat_members.last_read_id')
            ->where(fn ($query) => $query->whereNull('chat_messages.user_id')->orWhere('chat_messages.user_id', '!=', $user->id))
            ->whereNull('chat_messages.removed_at')
            ->groupBy('chat_members.chat_room_id')
            ->selectRaw('chat_members.chat_room_id as room, count(*) as unread')
            ->pluck('unread', 'room')->map(fn ($count): int => (int) $count)->all();
    }
}
