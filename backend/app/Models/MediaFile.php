<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/**
 * A file in the staff media library. Its random public key is its address when it sits in a public
 * folder: /media/{key}/{name}. Deleted files go to Trash.
 */
class MediaFile extends Model
{
    use HasCrmTrash;

    /** Types a browser may show in the page from a public link; everything else downloads. */
    public const INLINE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];

    protected $fillable = ['name'];

    protected $hidden = ['blob_id', 'public_key'];

    protected static function booted(): void
    {
        static::creating(function (MediaFile $file): void {
            $file->public_key ??= Str::random(40);
            $file->blob_id ??= (string) Str::uuid();
        });
    }

    protected function casts(): array
    {
        return ['size' => 'integer'];
    }

    public function folder(): BelongsTo
    {
        return $this->belongsTo(MediaFolder::class, 'folder_id');
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function storagePath(): string
    {
        return 'media/'.$this->blob_id;
    }

    /** /media/{key}/{name}, the public address of a file in a public folder. */
    public function publicPath(): string
    {
        $slug = Str::slug(pathinfo($this->name, PATHINFO_FILENAME));
        $extension = strtolower((string) preg_replace('/[^A-Za-z0-9]/', '', pathinfo($this->name, PATHINFO_EXTENSION)));

        return '/media/'.$this->public_key.'/'.($slug !== '' ? $slug : 'file').($extension !== '' ? '.'.$extension : '');
    }
}
