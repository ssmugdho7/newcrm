<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\CustomerFile;
use App\Models\Expense;
use App\Models\SalesDocument;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Attachments on contracts and proposals, estimates and invoices, and expenses (receipts).
 * Staff with sales.manage see them on the record. Files shared with the customer also show in
 * the customer's Files, through the usual customer file rules.
 */
class RecordFileController extends Controller
{
    public function index(string $type, int $id): JsonResponse
    {
        $files = $this->files($type, $id)->orderBy('name')->orderBy('id')->get(['id', 'name', 'size', 'customer_visible', 'created_at']);

        return response()->json(['data' => $files->map(fn (CustomerFile $file) => [
            'id' => $file->id, 'name' => $file->name, 'size' => $file->size, 'customer_visible' => $file->customer_visible,
            'created_at' => $file->created_at?->toISOString(),
        ])->all()]);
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

    /** @return Builder<CustomerFile> */
    private function files(string $type, int $id): Builder
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $model = ['agreement' => Agreement::class, 'sales-document' => SalesDocument::class, 'expense' => Expense::class][$type] ?? abort(404);
        $model::query()->findOrFail($id);

        return CustomerFile::query()->where(CustomerFile::RECORD_COLUMNS[$type], $id);
    }
}
