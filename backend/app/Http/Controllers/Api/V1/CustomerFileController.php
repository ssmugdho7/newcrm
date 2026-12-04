<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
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

class CustomerFileController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $this->viewer($request);
        $input = $request->validate([
            'page' => ['sometimes', 'integer', 'min:1', 'max:999999'],
            'customer_account_id' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = CustomerFile::query()->visibleTo($user)->with('account:id,name');
        if ($user->hasPermission(Permissions::FILES_MANAGE) && isset($input['customer_account_id'])) {
            $query->where('customer_account_id', $input['customer_account_id']);
        }

        return $this->page($query->orderByDesc('id')->paginate(24), $user);
    }

    public function accounts(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::FILES_MANAGE);
        $input = $request->validate([
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:999999'],
        ]);
        $query = CustomerAccount::query()->select(['id', 'name'])->orderBy('name')->orderBy('id');
        if (! empty($input['q'])) {
            $query->whereLike('name', '%'.$input['q'].'%');
        }
        $page = $query->paginate(30);

        return response()->json(['data' => $page->items(), 'meta' => $this->meta($page)]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $this->viewer($request);
        $administrator = $user->hasPermission(Permissions::FILES_MANAGE);
        $input = $request->validate([
            'file' => ['required', File::types(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'txt'])->max(2048)],
            'customer_account_id' => $administrator ? ['required', 'integer', Rule::exists('customer_accounts', 'id')] : ['prohibited'],
            'customer_visible' => $administrator ? ['sometimes', 'boolean'] : ['prohibited'],
        ]);

        $file = $input['file'];
        $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $file->getClientOriginalName()) ?? ''), 180, '');
        $record = new CustomerFile([
            'customer_account_id' => $administrator ? $input['customer_account_id'] : $user->customer_account_id,
            'uploaded_by' => $user->id,
            'name' => $name !== '' && $name !== '.' && $name !== '..' ? $name : 'Document',
            'blob_id' => (string) Str::uuid(),
            'size' => $file->getSize(),
            'customer_visible' => $administrator && $request->boolean('customer_visible'),
            'customer_upload' => ! $administrator,
        ]);

        $disk = Storage::disk('local');
        abort_unless($disk->putFileAs('customer-files', $file, $record->blob_id), 503, 'The file could not be saved.');
        try {
            $record->save();
        } catch (Throwable $error) {
            $disk->delete($record->storagePath());

            throw $error;
        }

        return response()->json(['data' => $this->summary($record->load('account:id,name'), $user)], 201);
    }

    public function download(Request $request, int $id): StreamedResponse
    {
        $user = $this->viewer($request);
        $record = CustomerFile::query()->visibleTo($user)->findOrFail($id);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($record->storagePath()), 404);

        return $disk->download($record->storagePath(), $record->name, [
            'Content-Type' => 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function share(Request $request, int $id): Response
    {
        Gate::authorize(Permissions::FILES_MANAGE);
        $request->validate(['customer_visible' => ['required', 'boolean']]);

        DB::transaction(function () use ($request, $id): void {
            $file = CustomerFile::query()->lockForUpdate()->findOrFail($id);
            $file->customer_visible = $request->boolean('customer_visible');
            $file->save();
        });

        return response()->noContent();
    }

    public function destroy(Request $request, int $id): Response
    {
        $user = $this->viewer($request);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($user, $id): void {
            $query = CustomerFile::query();
            if ($user->role === UserRole::Customer) {
                $query->ownedByContact($user);
            }
            $query->lockForUpdate()->findOrFail($id)->moveToTrash($user);
        });

        return response()->noContent();
    }

    public function trash(Request $request): JsonResponse
    {
        $user = $this->contact($request);
        $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:999999']]);
        $page = CustomerFile::onlyTrashed()->ownedByContact($user)->where('deleted_by', $user->id)
            ->orderByDesc('deleted_at')->orderByDesc('id')->paginate(24);

        return $this->page($page, $user);
    }

    public function restore(Request $request, int $id): Response
    {
        $user = $this->contact($request);
        DB::transaction(function () use ($user, $id): void {
            $record = CustomerFile::onlyTrashed()->ownedByContact($user)->where('deleted_by', $user->id)
                ->lockForUpdate()->findOrFail($id);
            abort_unless(Storage::disk('local')->exists($record->storagePath()), 409, 'The stored file is unavailable.');
            $record->restoreFromTrash();
        });

        return response()->noContent();
    }

    private function contact(Request $request): User
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);

        return $user;
    }

    private function viewer(Request $request): User
    {
        $user = $request->user();

        return $user->hasPermission(Permissions::FILES_MANAGE) ? $user : $this->contact($request);
    }

    private function page(LengthAwarePaginator $page, User $user): JsonResponse
    {
        return response()->json([
            'data' => $page->getCollection()->map(fn (CustomerFile $file) => $this->summary($file, $user)),
            'meta' => $this->meta($page),
        ]);
    }

    private function meta(LengthAwarePaginator $page): array
    {
        return ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()];
    }

    private function summary(CustomerFile $file, User $user): array
    {
        $data = [
            'id' => $file->id,
            'name' => $file->name,
            'size' => $file->size,
            'uploaded_at' => $file->created_at->toISOString(),
            'deleted_at' => $file->deleted_at?->toISOString(),
            'can_delete' => $user->hasPermission(Permissions::FILES_MANAGE) || ($file->customer_upload && (int) $file->uploaded_by === $user->id),
        ];

        if ($user->hasPermission(Permissions::FILES_MANAGE)) {
            $data['account'] = $file->account?->name;
            $data['customer_visible'] = $file->customer_visible;
            $data['customer_upload'] = $file->customer_upload;
        }

        return $data;
    }
}
