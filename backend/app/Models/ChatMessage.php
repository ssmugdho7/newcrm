<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/** One chat message, with an optional file stored privately under chat-files/. Reactions are {emoji: [user ids]}. */
class ChatMessage extends Model
{
    public const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🎉'];

    /** Shown in the conversation; everything else is a download. */
    public const IMAGES = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif'];

    protected $fillable = ['chat_room_id', 'user_id', 'body', 'file_name', 'blob_id', 'file_size', 'reactions', 'edited_at', 'removed_at'];

    protected function casts(): array
    {
        return ['reactions' => 'array', 'edited_at' => 'datetime', 'removed_at' => 'datetime', 'file_size' => 'integer'];
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(ChatRoom::class, 'chat_room_id');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function storagePath(): string
    {
        return 'chat-files/'.$this->blob_id;
    }

    public function imageType(): ?string
    {
        return self::IMAGES[Str::lower(pathinfo((string) $this->file_name, PATHINFO_EXTENSION))] ?? null;
    }

    /** One line for conversation lists. */
    public function preview(): string
    {
        return match (true) {
            $this->removed_at !== null => 'Message removed',
            filled($this->body) => Str::limit(Str::squish($this->body), 90),
            $this->imageType() !== null => 'Photo',
            default => Str::limit((string) $this->file_name, 90),
        };
    }
}
