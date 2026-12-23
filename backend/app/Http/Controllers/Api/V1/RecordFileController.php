<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\CustomerFile;
use App\Models\Expense;
use App\Models\SalesDocument;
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
 * Attachments on contracts and proposals, estimates and invoices, and expenses (receipts).
 * Staff with sales.view (or sales.manage) see them on the record. Files shared with the customer also show in
 * the customer's Files, through the usual customer file rules. Staff with sales.manage add files,
 * and move them to Trash with a typed confirmation. On a contract or proposal a file can say what it is, such as an
 * exhibit: shared ones with a label are on the page where the customer signs, and are kept once it is signed.
 */
class RecordFileController extends Controller
{
    public const SIGNED = 'The customer signed with this attachment, so it stays as it was.';

    public function index(string $type, int $id): JsonResponse
    {
        $files = $this->files($type, $id)->orderBy('name')->orderBy('id')->withCount('contacts')->get();

        return response()->json(['data' => $files->map(fn (CustomerFile $file) => $this->summary($file))->all()]);
    }

    public function store(Request $request, string $type, int $id): JsonResponse
    {
        $owner = $this->record($type, $id);
        $account = $owner->getAttribute('customer_account_id');
        $input = $request->validate([
            'file' => ['required', UploadTypes::rule()],
            // Sharing needs a customer to share with; an overhead expense has none.
            'customer_visible' => $account === null ? ['sometimes', 'boolean', 'declined'] : ['sometimes', 'boolean'],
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
        $record->forceFill([CustomerFile::RECORD_COLUMNS[$type] => $id, 'label' => $input['label'] ?? null]);

        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('customer-files', $file, $record->blob_id), 503, 'The file could not be saved.');
        try {
            $record->save();
        } catch (Throwable $error) {
            $disk->delete($record->storagePath());

            throw $error;
        }

        return response()->json(['data' => $this->summary($record)], 201);
    }

    /** Shares an attachment with the customer or stops, and says what it is. */
    public function update(Request $request, string $type, int $id, int $file): JsonResponse
    {
        $owner = $this->record($type, $id);
        $input = $request->validate([
            'customer_visible' => $owner->getAttribute('customer_account_id') === null ? ['sometimes', 'boolean', 'declined'] : ['sometimes', 'boolean'],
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
            'created_at' => $file->created_at?->toISOString(),
        ];
    }

    /** Only attachments of contracts and proposals say what they are. @return list<mixed> */
    private function labelRule(string $type): array
    {
        return $type === 'agreement' ? ['sometimes', 'nullable', Rule::in(CustomerFile::LABELS)] : ['prohibited'];
    }

    private function record(string $type, int $id, string $ability = Permissions::SALES_MANAGE): Model
    {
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
