<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CustomerFile;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Support\UploadTypes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * Files on a project page for the people working on it. Project members (or project managers) see and
 * download every file of the project's customer account, and attach files to the project, without the
 * account-wide "Manage customer files" grant.
 */
class ProjectFileController extends Controller
{
    public function index(Request $request, int $project): JsonResponse
    {
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $files = CustomerFile::query()->where('customer_account_id', $record->customer_account_id)
            ->withCount('contacts')->orderByRaw('CASE WHEN project_id = ? THEN 0 ELSE 1 END', [$record->id])->latest()->latest('id')->limit(200)->get();

        return response()->json(['data' => $files->map(fn (CustomerFile $file) => [
            'id' => $file->id, 'name' => $file->name, 'size' => $file->size, 'link_url' => $file->link_url, 'uploaded_at' => $file->created_at?->toIso8601String(),
            'customer_visible' => $file->customer_visible, 'customer_upload' => $file->customer_upload, 'shared_contacts' => $file->contacts_count, 'this_project' => $file->project_id === $record->id,
        ])->all()]);
    }

    public function store(Request $request, int $project): JsonResponse
    {
        $user = $request->user();
        $record = Project::query()->forStaff($user)->findOrFail($project);
        $input = $request->validate([
            'file' => ['required', UploadTypes::rule()],
            'customer_visible' => ['sometimes', 'boolean'],
        ]);
        $upload = $input['file'];
        $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $upload->getClientOriginalName()) ?? ''), 180, '');
        $file = new CustomerFile([
            'customer_account_id' => $record->customer_account_id,
            'uploaded_by' => $user->id,
            'name' => $name !== '' && $name !== '.' && $name !== '..' ? $name : 'Document',
            'blob_id' => (string) Str::uuid(),
            'size' => $upload->getSize(),
            'customer_visible' => $request->boolean('customer_visible') && $record->client_visible,
            'customer_upload' => false,
        ]);
        $file->project_id = $record->id;
        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('customer-files', $upload, $file->blob_id), 503, 'The file could not be saved.');
        try {
            $file->save();
        } catch (Throwable $error) {
            $disk->delete($file->storagePath());

            throw $error;
        }
        ProjectActivity::record($record->id, $user, 'file.added', "attached {$file->name}");

        return response()->json(['data' => ['id' => $file->id, 'name' => $file->name]], 201);
    }

    public function download(Request $request, int $project, int $file): StreamedResponse
    {
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $item = CustomerFile::query()->where('customer_account_id', $record->customer_account_id)->findOrFail($file);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($item->storagePath()), 404);

        return $disk->download($item->storagePath(), $item->name, [
            'Content-Type' => 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
