<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\CustomerFile;
use App\Models\Expense;
use App\Models\Lead;
use App\Models\ProjectActivity;
use App\Models\RecordActivity;
use App\Models\RecordNote;
use App\Models\SalesDocument;
use App\Models\Task;
use App\Support\Permissions;
use App\Support\UploadTypes;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * Attachments on contracts and proposals, estimates and invoices, expenses (receipts), leads, tasks and notes.
 * Staff with sales.view (or sales.manage) see them on the record. Files shared with the customer also show in
 * the customer's Files, through the usual customer file rules. Staff with sales.manage add files,
 * and move them to Trash with a typed confirmation. On a contract or proposal a file can say what it is, such as an
 * exhibit: shared ones with a label are on the page where the customer signs, and are kept once it is signed.
 * On a lead or a task, whoever can work on it sees and adds them, whatever their sales rights. On a note, whoever reads the note
 * sees them, and whoever may change it adds them; the customer never does.
 */
class RecordFileController extends Controller
{
    public const SIGNED = 'The customer signed with this attachment, so it stays as it was.';

    public function index(string $type, int $id): JsonResponse
    {
        $files = $this->files($type, $id)->with('uploader:id,name')->orderBy('name')->orderBy('id')->withCount('contacts')->get();

        return response()->json(['data' => $files->map(fn (CustomerFile $file) => $this->summary($file))->all()]);
    }

    public function store(Request $request, string $type, int $id): JsonResponse
    {
        $owner = $this->record($type, $id);
        $account = $this->account($owner);
        $input = $request->validate([
            'file' => ['required', UploadTypes::rule()],
            'customer_visible' => $this->sharing($type, $account),
            'label' => $this->labelRule($type),
        ], ['customer_visible.declined' => 'This record has no customer to share the file with.']);

        $file = $input['file'];
        $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $file->getClientOriginalName()) ?? ''), 180, '');
        $record = new CustomerFile([
            'customer_account_id' => $account,
            'uploaded_by' => $request->user()->id,
            'name' => $name !== '' && $name !== '.' && $name !== '..' ? $name : 'Document',
            'blob_id' => (string) Str::uuid(),
            'size' => $file->getSize(),
            'customer_visible' => $account !== null && $request->boolean('customer_visible'),
            'customer_upload' => false,
        ]);
        $record->forceFill([CustomerFile::RECORD_COLUMNS[$type] => $id, 'label' => $input['label'] ?? null, ...($owner instanceof Task ? ['project_id' => $owner->project_id] : [])]);

        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('customer-files', $file, $record->blob_id), 503, 'The file could not be saved.');
        try {
            $record->save();
        } catch (Throwable $error) {
            $disk->delete($record->storagePath());

            throw $error;
        }
        if ($owner instanceof Lead) {
            RecordActivity::record('lead', $owner->id, 'file', "Added the file {$record->name}");
        } elseif ($owner instanceof Task) {
            ProjectActivity::record($owner->project_id, $request->user(), 'file.added', "attached a file to {$owner->name}", $owner->id);
        }

        return response()->json(['data' => $this->summary($record)], 201);
    }

    /** Shares an attachment with the customer or stops, and says what it is. */
    public function update(Request $request, string $type, int $id, int $file): JsonResponse
    {
        $owner = $this->record($type, $id);
        $input = $request->validate([
            'customer_visible' => $this->sharing($type, $this->account($owner)),
            'label' => $this->labelRule($type),
        ], ['customer_visible.declined' => 'This record has no customer to share the file with.']);
        $record = DB::transaction(function () use ($type, $id, $file, $input): CustomerFile {
            $record = $this->files($type, $id)->lockForUpdate()->findOrFail($file);
            abort_if($record->signed_with, 409, self::SIGNED);
            $record->forceFill($input)->save();

            return $record;
        });

        return response()->json(['data' => $this->summary($record->loadCount('contacts'))]);
    }

    /** Moves the file to Trash, where an administrator can restore it. */
    public function destroy(Request $request, string $type, int $id, int $file): Response
    {
        $this->record($type, $id);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($request, $type, $id, $file): void {
            $record = $this->files($type, $id)->lockForUpdate()->findOrFail($file);
            abort_if($record->signed_with, 409, self::SIGNED);
            abort_unless($this->removable($record), 403);
            $record->moveToTrash($request->user());
        });

        return response()->noContent();
    }

    public function download(string $type, int $id, int $file): StreamedResponse
    {
        $item = $this->files($type, $id)->findOrFail($file);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($item->storagePath()), 404);

        return $disk->download($item->storagePath(), $item->name, [
            'Content-Type' => 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** @return array<string, mixed> */
    private function summary(CustomerFile $file): array
    {
        return [
            'id' => $file->id, 'name' => $file->name, 'size' => $file->size, 'customer_visible' => (bool) $file->customer_visible,
            'link_url' => $file->link_url, 'label' => $file->label, 'locked' => (bool) $file->signed_with, 'shared_contacts' => (int) $file->contacts_count,
            'created_at' => $file->created_at?->toISOString(), 'uploaded_by' => $file->uploader?->name, 'can_delete' => $this->removable($file),
        ];
    }

    /** On a task, everybody on it adds files. Removing somebody else's takes the projects grant. */
    private function removable(CustomerFile $file): bool
    {
        return $file->task_id === null || (int) $file->uploaded_by === auth()->id() || Gate::allows(Permissions::PROJECTS_MANAGE);
    }

    /** Whose file it is besides the record's own: a task's customer may be its project's, a lead's is the one it became. */
    private function account(Model $owner): ?int
    {
        return match (true) {
            $owner instanceof Lead => $owner->customer()->value('id'),
            $owner instanceof Task => $owner->customer_account_id ?? $owner->project?->customer_account_id,
            $owner instanceof RecordNote => null,
            default => $owner->getAttribute('customer_account_id'),
        };
    }

    /** Sharing needs a customer to share with, and on a task somebody who manages projects. @return list<mixed> */
    private function sharing(string $type, ?int $account): array
    {
        return $account === null || $type === 'lead' || ($type === 'task' && ! Gate::allows(Permissions::PROJECTS_MANAGE)) ? ['sometimes', 'boolean', 'declined'] : ['sometimes', 'boolean'];
    }

    /** Only attachments of contracts and proposals say what they are. @return list<mixed> */
    private function labelRule(string $type): array
    {
        return $type === 'agreement' ? ['sometimes', 'nullable', Rule::in(CustomerFile::LABELS)] : ['prohibited'];
    }

    private function record(string $type, int $id, string $ability = Permissions::SALES_MANAGE): Model
    {
        if ($type === 'lead') {
            $lead = Lead::query()->visibleTo(auth()->user())->findOrFail($id);
            abort_unless($ability === Permissions::SALES_VIEW || Gate::allows('update', $lead), 403);

            return $lead;
        }
        if ($type === 'task') {
            return TaskWorkController::visibleTasks(auth()->user())->findOrFail($id);
        }
        if ($type === 'note') {
            $note = RecordNote::query()->visibleTo(auth()->user())->findOrFail($id);
            abort_unless(auth()->user()->isStaff() && ($ability === Permissions::SALES_VIEW || $note->editableBy(auth()->user())), 403);

            return $note;
        }
        Gate::authorize($ability);
        $model = ['agreement' => Agreement::class, 'sales-document' => SalesDocument::class, 'expense' => Expense::class][$type] ?? abort(404);

        return $model::query()->findOrFail($id);
    }

    /** @return Builder<CustomerFile> */
    private function files(string $type, int $id): Builder
    {
        $this->record($type, $id, Permissions::SALES_VIEW);

        return CustomerFile::query()->where(CustomerFile::RECORD_COLUMNS[$type], $id);
    }
}
