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
 * and move them to Trash with a typed confirmation.
 */
class RecordFileController extends Controller
{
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
        $record->forceFill([CustomerFile::RECORD_COLUMNS[$type] => $id]);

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

    /** Moves the file to Trash, where an administrator can restore it. */
    public function destroy(Request $request, string $type, int $id, int $file): Response
    {
        $this->record($type, $id);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(fn () => $this->files($type, $id)->lockForUpdate()->findOrFail($file)->moveToTrash($request->user()));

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
            'link_url' => $file->link_url, 'shared_contacts' => (int) $file->contacts_count,
            'created_at' => $file->created_at?->toISOString(),
        ];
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
