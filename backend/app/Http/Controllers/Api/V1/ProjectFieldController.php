<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectPhoto;
use App\Models\ProjectSignoff;
use App\Models\Task;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PhotoThumbnail;
use App\Support\SignatureImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/** Job-site photos and signed sign-offs on a project (legacy project and task signature add-ons). */
class ProjectFieldController extends Controller
{
    public function index(Request $request, int $project): JsonResponse
    {
        $record = Project::query()->forStaff($request->user())->findOrFail($project);

        return response()->json(['data' => $this->field($record, false)]);
    }

    public function portalIndex(Request $request, int $project): JsonResponse
    {
        Gate::authorize('viewAny', Project::class);
        $record = Project::query()->forCustomer($request->user())->findOrFail($project);

        return response()->json(['data' => $this->field($record, true)]);
    }

    public function upload(Request $request, int $project): JsonResponse
    {
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $input = $request->validate([
            'photo' => ['required', File::types(['jpg', 'jpeg', 'png', 'webp'])->max(5120)],
            'caption' => ['nullable', 'string', 'max:200'],
            'task_id' => ['nullable', 'integer'],
            'customer_visible' => ['sometimes', 'boolean'],
        ]);
        $file = $input['photo'];
        $mime = $file->getMimeType();
        $size = @getimagesize($file->getRealPath());
        if (! in_array($mime, ProjectPhoto::TYPES, true) || $size === false) {
            throw ValidationException::withMessages(['photo' => 'Choose a JPEG, PNG or WebP photo.']);
        }
        $photo = new ProjectPhoto;
        $photo->forceFill([
            'project_id' => $record->id,
            'task_id' => $this->task($record, $input['task_id'] ?? null),
            'uploaded_by' => $request->user()->id,
            'caption' => filled($input['caption'] ?? null) ? trim($input['caption']) : null,
            'blob_id' => (string) Str::uuid(),
            'mime' => $mime,
            'size' => $file->getSize(),
            'customer_visible' => $request->boolean('customer_visible'),
        ]);
        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('project-photos', $file, $photo->blob_id), 503, 'The photo could not be saved.');
        try {
            $photo->save();
        } catch (Throwable $error) {
            $disk->delete($photo->storagePath());

            throw $error;
        }
        ProjectActivity::record($record->id, $request->user(), 'photo.added', 'added a site photo'.($photo->caption ? ": {$photo->caption}" : ''), $photo->task_id);

        return response()->json(['data' => $this->photo($photo->load('uploader:id,name', 'task:id,name'), false)], 201);
    }

    public function update(Request $request, int $project, int $photo): JsonResponse
    {
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $input = $request->validate(['caption' => ['nullable', 'string', 'max:200'], 'customer_visible' => ['required', 'boolean']]);
        $item = $record->hasMany(ProjectPhoto::class)->findOrFail($photo);
        $item->forceFill(['caption' => filled($input['caption'] ?? null) ? trim($input['caption']) : null, 'customer_visible' => (bool) $input['customer_visible']])->save();

        return response()->json(['data' => $this->photo($item->load('uploader:id,name', 'task:id,name'), false)]);
    }

    /** Removed for good, so it asks for the typed confirmation. The uploader or a project manager may delete. */
    public function destroy(Request $request, int $project, int $photo): Response
    {
        $user = $request->user();
        $record = Project::query()->forStaff($user)->findOrFail($project);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this photo.']);
        }
        $item = $record->hasMany(ProjectPhoto::class)->findOrFail($photo);
        abort_unless($item->uploaded_by === $user->id || $user->hasPermission(Permissions::PROJECTS_MANAGE), 403);
        $item->delete();
        Storage::disk('local')->delete([$item->storagePath(), PhotoThumbnail::path($item->storagePath())]);
        ProjectActivity::record($record->id, $user, 'photo.deleted', 'deleted a site photo');

        return response()->noContent();
    }

    public function image(Request $request, int $project, int $photo): StreamedResponse
    {
        $record = Project::query()->forStaff($request->user())->findOrFail($project);

        return $this->stream($record->hasMany(ProjectPhoto::class)->findOrFail($photo), $request->query('size') === 'thumb');
    }

    public function portalImage(Request $request, int $project, int $photo): StreamedResponse
    {
        Gate::authorize('viewAny', Project::class);
        $record = Project::query()->forCustomer($request->user())->findOrFail($project);

        return $this->stream($record->hasMany(ProjectPhoto::class)->where('customer_visible', true)->findOrFail($photo), $request->query('size') === 'thumb');
    }

    public function sign(Request $request, int $project): JsonResponse
    {
        $user = $request->user();
        $record = Project::query()->forStaff($user)->findOrFail($project);

        return response()->json(['data' => $this->signoff($this->recordSignoff($request, $record, $user, false), true)], 201);
    }

    public function portalSign(Request $request, int $project): JsonResponse
    {
        Gate::authorize('viewAny', Project::class);
        $user = $request->user();
        $record = Project::query()->forCustomer($user)->findOrFail($project);

        return response()->json(['data' => $this->signoff($this->recordSignoff($request, $record, $user, true), false)], 201);
    }

    private function recordSignoff(Request $request, Project $project, User $user, bool $customer): ProjectSignoff
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'signature' => ['required', 'string', 'max:300000'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'task_id' => ['nullable', 'integer'],
            'agree' => ['accepted'],
        ]);
        SignatureImage::check((string) $input['signature']);
        $task = $this->task($project, $input['task_id'] ?? null, $customer);
        $signoff = new ProjectSignoff;
        $signoff->forceFill([
            'project_id' => $project->id, 'task_id' => $task, 'signed_by' => $user->id, 'signer_role' => $customer ? 'customer' : 'staff',
            'signed_name' => trim($input['name']), 'notes' => filled($input['notes'] ?? null) ? trim($input['notes']) : null,
            'signature' => $input['signature'], 'signer_ip' => $request->ip(),
        ])->save();
        $taskName = $task ? Task::query()->whereKey($task)->value('name') : null;
        ProjectActivity::record($project->id, $user, 'signoff.signed', 'signed off '.($taskName ? "task {$taskName}" : 'the project').' as '.$signoff->signed_name, $task);
        if ($customer) {
            CrmNotification::send($project->members()->pluck('users.id')->all(), null, 'project.signoff',
                "{$signoff->signed_name} signed off {$project->name}", $taskName ? "Task: {$taskName}" : null, '/admin/projects/'.$project->id);
        }

        return $signoff->load('task:id,name');
    }

    /** A task of this project, and for customers one they can see. */
    private function task(Project $project, mixed $id, bool $customer = false): ?int
    {
        if ($id === null) {
            return null;
        }
        $query = Task::query()->where('project_id', $project->id)->whereKey((int) $id);
        if ($customer) {
            $query->where('client_visible', true);
        }

        return $query->value('id') ?? throw ValidationException::withMessages(['task_id' => 'Choose a task on this project.']);
    }

    private function stream(ProjectPhoto $photo, bool $thumbnail = false): StreamedResponse
    {
        $disk = Storage::disk('local');
        abort_unless($disk->exists($photo->storagePath()), 404);

        $small = $thumbnail ? PhotoThumbnail::make($photo->storagePath()) : null;

        return $disk->response($small ?? $photo->storagePath(), 'photo-'.$photo->id, [
            'Content-Type' => $small === null ? $photo->mime : 'image/jpeg',
            'Cache-Control' => 'private, max-age=300',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    /** @return array<string, mixed> */
    private function field(Project $project, bool $customer): array
    {
        $photos = $project->hasMany(ProjectPhoto::class)->with(['uploader:id,name', 'task:id,name'])
            ->when($customer, fn ($query) => $query->where('customer_visible', true))->latest()->latest('id')->limit(500)->get();
        $signoffs = $project->hasMany(ProjectSignoff::class)->with('task:id,name')->latest('id')->limit(100)->get();
        $tasks = $project->tasks()->when($customer, fn ($query) => $query->where('client_visible', true))->orderBy('name')->limit(500)->get(['id', 'name']);

        return [
            'photos' => $photos->map(fn (ProjectPhoto $photo) => $this->photo($photo, $customer))->all(),
            'signoffs' => $signoffs->map(fn (ProjectSignoff $signoff) => $this->signoff($signoff, ! $customer))->all(),
            'tasks' => $tasks->map(fn (Task $task) => ['id' => $task->id, 'name' => $task->name])->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function photo(ProjectPhoto $photo, bool $customer): array
    {
        return [
            'id' => $photo->id, 'caption' => $photo->caption, 'taken_at' => $photo->created_at?->toIso8601String(),
            'task' => $photo->task ? ['id' => $photo->task->id, 'name' => $photo->task->name] : null,
        ] + ($customer ? [] : ['customer_visible' => $photo->customer_visible, 'uploaded_by' => $photo->uploader?->name, 'uploaded_by_id' => $photo->uploaded_by, 'size' => $photo->size]);
    }

    /** @return array<string, mixed> */
    private function signoff(ProjectSignoff $signoff, bool $staff): array
    {
        return [
            'id' => $signoff->id, 'signed_name' => $signoff->signed_name, 'signer_role' => $signoff->signer_role, 'notes' => $signoff->notes,
            'signature' => $signoff->signature, 'signed_at' => $signoff->created_at?->toIso8601String(),
            'task' => $signoff->task ? ['id' => $signoff->task->id, 'name' => $signoff->task->name] : null,
        ] + ($staff ? ['signer_ip' => $signoff->signer_ip] : []);
    }
}
