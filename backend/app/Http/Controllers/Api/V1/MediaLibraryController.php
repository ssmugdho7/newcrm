<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\MediaFile;
use App\Models\MediaFolder;
use App\Models\User;
use App\Support\MediaLibrary;
use App\Support\UploadTypes;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * The staff media library (legacy Media): folders and files that aren't tied to one customer or
 * record, such as logos, product sheets and photos for emails and contracts. See MediaLibrary for who
 * may see and change what. Customers have no access.
 */
class MediaLibraryController extends Controller
{
    /** Files and folders shown at once; search returns the best matches up to this many. */
    private const LIMIT = 500;

    /** A folder's contents (or the top level with ?folder omitted), or files matching ?q across every folder this person can open. */
    public function index(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'folder' => ['nullable', 'integer', 'min:1'],
            'q' => ['nullable', 'string', 'max:100'],
        ]);
        $library = MediaLibrary::for($user);
        $query = trim((string) ($input['q'] ?? ''));

        if ($query !== '') {
            $files = $this->visibleFiles($library, $user)
                ->where('name', 'like', '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $query).'%')
                ->with('uploader:id,name')->orderBy('name')->limit(100)->get();

            return response()->json(['data' => [
                'folder' => null, 'trail' => [], 'folders' => [],
                'files' => $files->map(fn (MediaFile $file): array => $library->presentFile($file) + ['folder' => $file->folder_id ? $library->trail($library->folder($file->folder_id)) : []])->all(),
            ]]);
        }

        $folder = null;
        if (! empty($input['folder'])) {
            $folder = $library->folder((int) $input['folder']);
            abort_unless($folder !== null && $library->canSee($folder), 404);
        }
        $folders = MediaFolder::query()->where('parent_id', $folder?->id)->orderBy('name')->limit(self::LIMIT)->get()
            ->filter(fn (MediaFolder $child): bool => $library->canSee($library->folder($child->id)))
            ->map(fn (MediaFolder $child): array => $library->presentFolder($library->folder($child->id)));
        $files = MediaFile::query()->where('folder_id', $folder?->id)
            ->when($folder === null, fn (Builder $q) => $q->where('uploaded_by', $user->id))
            ->with('uploader:id,name')->orderBy('name')->limit(self::LIMIT)->get();

        return response()->json(['data' => [
            'folder' => $folder ? $library->presentFolder($folder) : null,
            'trail' => $folder ? $library->trail($folder) : [],
            'folders' => $folders->values()->all(),
            'files' => $files->map(fn (MediaFile $file): array => $library->presentFile($file))->all(),
        ], 'meta' => [
            'upload_types' => UploadTypes::allowed(),
            // Every folder this person can open, for "Move to…".
            'folders' => collect($library->visibleFolderIds())->map(fn (int $id): array => [
                'id' => $id, 'path' => implode(' / ', array_column($library->trail($library->folder($id)), 'name')),
            ])->sortBy('path', SORT_NATURAL | SORT_FLAG_CASE)->values()->take(self::LIMIT)->all(),
        ]]);
    }

    public function storeFolder(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'parent_id' => ['nullable', 'integer'],
            'visibility' => ['required_without:parent_id', 'nullable', Rule::in(MediaFolder::VISIBILITIES)],
        ], ['visibility.required_without' => 'Choose who can see the folder.']);
        $library = MediaLibrary::for($user);
        $parent = null;
        if (! empty($input['parent_id'])) {
            $parent = $library->folder((int) $input['parent_id']);
            abort_unless($parent !== null && $library->canSee($parent), 404);
            if ($library->depth($parent) >= MediaFolder::MAX_DEPTH) {
                throw ValidationException::withMessages(['name' => 'Folders can go '.MediaFolder::MAX_DEPTH.' levels deep. Add it higher up.']);
            }
        }
        $name = $this->folderName($input['name'], $parent?->id);

        $folder = new MediaFolder(['name' => $name]);
        $folder->forceFill(['parent_id' => $parent?->id, 'visibility' => $parent ? null : $input['visibility'], 'owner_id' => $user->id])->save();

        return response()->json(['data' => MediaLibrary::for($user)->presentFolder($folder)], 201);
    }

    public function updateFolder(Request $request, int $folder): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'visibility' => ['sometimes', 'required', Rule::in(MediaFolder::VISIBILITIES)],
        ]);
        $library = MediaLibrary::for($user);
        $record = $library->folder($folder);
        abort_unless($record !== null && $library->canSee($record), 404);
        abort_unless($library->canManage($record), 403, 'Only the folder\'s owner or an administrator can change it.');
        if (array_key_exists('visibility', $input) && $record->parent_id !== null) {
            throw ValidationException::withMessages(['visibility' => 'A folder inside another one follows that folder. Change the top folder instead.']);
        }

        $model = MediaFolder::query()->findOrFail($folder);
        if (array_key_exists('name', $input)) {
            $model->name = $this->folderName($input['name'], $model->parent_id, $model->id);
        }
        if (array_key_exists('visibility', $input)) {
            $model->visibility = $input['visibility'];
        }
        $model->save();

        return response()->json(['data' => MediaLibrary::for($user)->presentFolder($model)]);
    }

    /** Only an empty folder can be deleted. Files already in Trash move to their uploader's own files. */
    public function destroyFolder(Request $request, int $folder): Response
    {
        $user = $this->staff($request);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]], ['confirmation.in' => 'Type DELETE to delete the folder.']);
        $library = MediaLibrary::for($user);
        $record = $library->folder($folder);
        abort_unless($record !== null && $library->canSee($record), 404);
        abort_unless($library->canManage($record), 403, 'Only the folder\'s owner or an administrator can delete it.');

        DB::transaction(function () use ($folder): void {
            $model = MediaFolder::query()->lockForUpdate()->findOrFail($folder);
            abort_if(MediaFolder::query()->where('parent_id', $model->id)->exists() || MediaFile::query()->where('folder_id', $model->id)->exists(),
                409, 'Empty the folder first: move or delete what is in it.');
            MediaFile::onlyTrashed()->where('folder_id', $model->id)->update(['folder_id' => null]);
            $model->delete();
        });

        return response()->noContent();
    }

    public function storeFile(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'file' => ['required', UploadTypes::rule()],
            'folder_id' => ['nullable', 'integer'],
        ], ['file.mimes' => 'This type of file isn\'t allowed. Allowed: '.UploadTypes::label().'.']);
        $library = MediaLibrary::for($user);
        $folder = null;
        if (! empty($input['folder_id'])) {
            $folder = $library->folder((int) $input['folder_id']);
            abort_unless($folder !== null && $library->canSee($folder), 404);
        }

        $upload = $input['file'];
        $record = new MediaFile(['name' => $this->fileName($upload->getClientOriginalName(), 'File')]);
        $record->forceFill([
            'folder_id' => $folder?->id, 'uploaded_by' => $user->id, 'size' => $upload->getSize(),
            'mime' => Str::limit((string) ($upload->getMimeType() ?: 'application/octet-stream'), 100, ''),
            'blob_id' => (string) Str::uuid(),
        ]);
        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('media', $upload, $record->blob_id), 503, 'The file could not be saved.');
        try {
            $record->save();
        } catch (Throwable $error) {
            $disk->delete($record->storagePath());

            throw $error;
        }

        return response()->json(['data' => MediaLibrary::for($user)->presentFile($record->load('uploader:id,name'))], 201);
    }

    /** Rename a file (its extension stays) or move it to another folder, or to "My files" with folder_id null. */
    public function updateFile(Request $request, int $file): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:180'],
            'folder_id' => ['sometimes', 'nullable', 'integer'],
        ]);
        $library = MediaLibrary::for($user);
        $record = MediaFile::query()->with('uploader:id,name')->findOrFail($file);
        abort_unless($library->canSeeFile($record), 404);
        abort_unless($library->canChangeFile($record), 403, 'Only the person who uploaded it, the folder\'s owner or an administrator can change this file.');

        if (array_key_exists('name', $input)) {
            $extension = pathinfo($record->name, PATHINFO_EXTENSION);
            $name = $this->fileName($input['name'], $record->name);
            if ($extension !== '' && strcasecmp(pathinfo($name, PATHINFO_EXTENSION), $extension) !== 0) {
                $name = Str::limit($name, 179 - strlen($extension), '').'.'.$extension;
            }
            $record->name = $name;
        }
        if (array_key_exists('folder_id', $input)) {
            $target = $input['folder_id'] ? $library->folder((int) $input['folder_id']) : null;
            if ($input['folder_id'] && ($target === null || ! $library->canSee($target))) {
                throw ValidationException::withMessages(['folder_id' => 'Choose a folder you can open.']);
            }
            // A file moved to "My files" becomes the mover's own.
            $record->folder_id = $target?->id;
            if ($target === null) {
                $record->uploaded_by = $user->id;
            }
        }
        $record->save();

        return response()->json(['data' => MediaLibrary::for($user)->presentFile($record->load('uploader:id,name'))]);
    }

    /** Moves the file to Trash, where an administrator can restore it. */
    public function destroyFile(Request $request, int $file): Response
    {
        $user = $this->staff($request);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]], ['confirmation.in' => 'Type DELETE to delete the file.']);
        $library = MediaLibrary::for($user);
        $record = MediaFile::query()->findOrFail($file);
        abort_unless($library->canSeeFile($record), 404);
        abort_unless($library->canChangeFile($record), 403, 'Only the person who uploaded it, the folder\'s owner or an administrator can delete this file.');
        $record->moveToTrash($user);

        return response()->noContent();
    }

    /** Downloads the file, or with ?inline=1 shows an image or PDF in the page (for previews). */
    public function download(Request $request, int $file): StreamedResponse
    {
        $user = $this->staff($request);
        $record = MediaFile::query()->findOrFail($file);
        abort_unless(MediaLibrary::for($user)->canSeeFile($record), 404);

        return $this->stream($record, $request->boolean('inline'), 'private, no-store');
    }

    /** The sign-in free link of a file in a public folder. Images and PDFs open in the browser. */
    public function publicShow(string $key): StreamedResponse
    {
        $record = MediaFile::query()->where('public_key', $key)->first();
        abort_unless($record !== null && MediaLibrary::for(null)->publicPath($record) !== null, 404);

        return $this->stream($record, true, 'public, max-age=300');
    }

    private function stream(MediaFile $record, bool $inline, string $cache): StreamedResponse
    {
        $disk = Storage::disk('local');
        abort_unless($disk->exists($record->storagePath()), 404);
        $show = $inline && in_array($record->mime, MediaFile::INLINE_TYPES, true);
        $headers = [
            'Content-Type' => $show ? $record->mime : 'application/octet-stream',
            'Cache-Control' => $cache,
            'X-Content-Type-Options' => 'nosniff',
        ];
        if ($show && $record->mime !== 'application/pdf') {
            $headers['Content-Security-Policy'] = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
        }

        return $show
            ? $disk->response($record->storagePath(), $record->name, $headers, 'inline')
            : $disk->download($record->storagePath(), $record->name, $headers);
    }

    /** @return Builder<MediaFile> */
    private function visibleFiles(MediaLibrary $library, User $user): Builder
    {
        $folders = $library->visibleFolderIds();

        return MediaFile::query()->where(fn (Builder $query) => $query
            ->where(fn (Builder $own) => $own->whereNull('folder_id')->where('uploaded_by', $user->id))
            ->when($folders !== [], fn (Builder $q) => $q->orWhereIn('folder_id', $folders)));
    }

    private function folderName(string $name, ?int $parent, ?int $except = null): string
    {
        $clean = trim((string) preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $name));
        if ($clean === '' || $clean === '.' || $clean === '..') {
            throw ValidationException::withMessages(['name' => 'Name the folder.']);
        }
        $taken = MediaFolder::query()->where('parent_id', $parent)->whereRaw('lower(name) = ?', [mb_strtolower($clean)])
            ->when($except, fn (Builder $q) => $q->whereKeyNot($except))->exists();
        if ($taken) {
            throw ValidationException::withMessages(['name' => 'A folder with that name is already here.']);
        }

        return Str::limit($clean, 120, '');
    }

    private function fileName(string $name, string $fallback): string
    {
        $clean = Str::limit(trim((string) preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $name)), 180, '');

        return $clean !== '' && $clean !== '.' && $clean !== '..' ? $clean : $fallback;
    }

    private function staff(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User && $user->isStaff(), 403);

        return $user;
    }
}
