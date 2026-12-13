<?php

namespace App\Support;

use App\Enums\UserRole;
use App\Models\MediaFile;
use App\Models\MediaFolder;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Who may see and change what in the media library, worked out from the folder tree once per request.
 *
 * - A top-level folder is private (its owner and administrators), team (all staff) or public (all
 *   staff, and its files have a link that works without signing in). Subfolders follow it.
 * - Files outside any folder are the uploader's own ("My files").
 * - The folder's owner, the top-level folder's owner and administrators rename, share and delete folders.
 * - The uploader, the top-level folder's owner and administrators rename, move and delete files.
 */
final class MediaLibrary
{
    /** @var Collection<int, MediaFolder> */
    private Collection $folders;

    public function __construct(private readonly ?User $user)
    {
        $this->folders = MediaFolder::query()->get(['id', 'parent_id', 'name', 'visibility', 'owner_id'])->keyBy('id');
    }

    public static function for(?User $user): self
    {
        return new self($user);
    }

    public function folder(int $id): ?MediaFolder
    {
        return $this->folders->get($id);
    }

    public function top(MediaFolder $folder): MediaFolder
    {
        $seen = 0;
        while ($folder->parent_id !== null && ($parent = $this->folders->get($folder->parent_id)) && $seen++ < 50) {
            $folder = $parent;
        }

        return $folder;
    }

    public function depth(MediaFolder $folder): int
    {
        $depth = 1;
        while ($folder->parent_id !== null && ($parent = $this->folders->get($folder->parent_id)) && $depth < 50) {
            $folder = $parent;
            $depth++;
        }

        return $depth;
    }

    public function visibility(MediaFolder $folder): string
    {
        $visibility = $this->top($folder)->visibility;

        return in_array($visibility, MediaFolder::VISIBILITIES, true) ? $visibility : 'private';
    }

    public function canSee(MediaFolder $folder): bool
    {
        return $this->isAdmin() || $this->visibility($folder) !== 'private' || $this->top($folder)->owner_id === $this->user?->id;
    }

    public function canManage(MediaFolder $folder): bool
    {
        return $this->isAdmin() || ($this->canSee($folder) && in_array($this->user?->id, [$folder->owner_id, $this->top($folder)->owner_id], true));
    }

    public function canSeeFile(MediaFile $file): bool
    {
        if ($file->folder_id === null) {
            return $file->uploaded_by === $this->user?->id;
        }
        $folder = $this->folders->get($file->folder_id);

        return $folder !== null && $this->canSee($folder);
    }

    public function canChangeFile(MediaFile $file): bool
    {
        if (! $this->canSeeFile($file)) {
            return false;
        }
        $folder = $file->folder_id !== null ? $this->folders->get($file->folder_id) : null;

        return $this->isAdmin() || $file->uploaded_by === $this->user?->id || ($folder !== null && $this->top($folder)->owner_id === $this->user?->id);
    }

    /** The file's public address, when its folder is public. */
    public function publicPath(MediaFile $file): ?string
    {
        $folder = $file->folder_id !== null ? $this->folders->get($file->folder_id) : null;

        return $folder !== null && $this->visibility($folder) === 'public' ? $file->publicPath() : null;
    }

    /** @return list<int> every folder this person can open */
    public function visibleFolderIds(): array
    {
        return $this->folders->filter(fn (MediaFolder $folder): bool => $this->canSee($folder))->keys()->all();
    }

    /** @return list<array{id: int, name: string}> from the top-level folder down to this one */
    public function trail(MediaFolder $folder): array
    {
        $trail = [];
        $current = $folder;
        while ($current !== null && count($trail) < 50) {
            array_unshift($trail, ['id' => $current->id, 'name' => $current->name]);
            $current = $current->parent_id !== null ? $this->folders->get($current->parent_id) : null;
        }

        return $trail;
    }

    /** @return array<string, mixed> */
    public function presentFolder(MediaFolder $folder): array
    {
        return [
            'id' => $folder->id, 'name' => $folder->name, 'parent_id' => $folder->parent_id,
            'visibility' => $this->visibility($folder), 'top_level' => $folder->parent_id === null,
            'can_manage' => $this->canManage($folder),
        ];
    }

    /** @return array<string, mixed> */
    public function presentFile(MediaFile $file): array
    {
        $kind = str_starts_with($file->mime, 'image/') ? 'image' : ($file->mime === 'application/pdf' ? 'pdf' : 'file');

        return [
            'id' => $file->id, 'name' => $file->name, 'mime' => $file->mime, 'size' => $file->size, 'kind' => $kind,
            'folder_id' => $file->folder_id, 'uploaded_by' => $file->uploader?->name,
            'created_at' => $file->created_at?->toISOString(), 'updated_at' => $file->updated_at?->toISOString(),
            'previewable' => in_array($file->mime, MediaFile::INLINE_TYPES, true),
            'public_path' => $this->publicPath($file), 'can_change' => $this->canChangeFile($file),
        ];
    }

    private function isAdmin(): bool
    {
        return $this->user?->role === UserRole::Admin;
    }
}
