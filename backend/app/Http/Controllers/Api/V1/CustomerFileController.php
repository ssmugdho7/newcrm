<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\User;
use App\Support\Permissions;
use App\Support\UploadTypes;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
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
        $query = CustomerFile::query()->visibleTo($user)->with($this->details($user));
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
            'file' => ['required', UploadTypes::rule()],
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

        return response()->json(['data' => $this->summary($record->load($this->details($user)), $user)], 201);
    }

    /** Keeps a Dropbox or Google Drive link among the customer's files. Nothing is downloaded or stored. */
    public function link(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::FILES_MANAGE);
        $input = $request->validate([
            'customer_account_id' => ['required', 'integer', Rule::exists('customer_accounts', 'id')],
            'name' => ['required', 'string', 'max:180'],
            'link_url' => ['required', 'string', 'max:2048'],
            'customer_visible' => ['sometimes', 'boolean'],
        ]);
        $url = CustomerFile::cloudLink($input['link_url']);
        if ($url === null) {
            throw ValidationException::withMessages(['link_url' => 'Paste a Dropbox or Google Drive link that starts with https://.']);
        }
        $record = CustomerFile::create([
            'customer_account_id' => $input['customer_account_id'], 'uploaded_by' => $request->user()->id, 'name' => trim($input['name']),
            'blob_id' => (string) Str::uuid(), 'size' => 0, 'link_url' => $url,
            'customer_visible' => $request->boolean('customer_visible'), 'customer_upload' => false,
        ]);

        return response()->json(['data' => $this->summary($record->load($this->details($request->user())), $request->user())], 201);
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
        $input = $request->validate([
            'customer_visible' => ['required', 'boolean'],
            // Only these contacts, when the whole account shouldn't see it.
            'contact_ids' => ['sometimes', 'array', 'max:100'],
            'contact_ids.*' => ['integer', 'distinct'],
        ]);

        DB::transaction(function () use ($request, $input, $id): void {
            $file = CustomerFile::query()->forStaff($request->user())->lockForUpdate()->findOrFail($id);
            abort_if($file->signed_with, 409, RecordFileController::SIGNED);
            $contacts = $request->boolean('customer_visible') ? [] : $input['contact_ids'] ?? [];
            $known = $contacts === [] || $file->customer_account_id === null ? 0 : User::query()->where('role', UserRole::Customer)
                ->where('customer_account_id', $file->customer_account_id)->whereIn('id', $contacts)->count();
            if ($known !== count($contacts)) {
                throw ValidationException::withMessages(['contact_ids' => 'Choose contacts of this file\'s customer.']);
            }
            $file->customer_visible = $request->boolean('customer_visible');
            $file->save();
            $file->contacts()->sync($contacts);
        });

        return response()->noContent();
    }

    public function destroy(Request $request, int $id): Response
    {
        $user = $this->viewer($request);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($user, $id): void {
            $query = CustomerFile::query();
            $user->role === UserRole::Customer ? $query->ownedByContact($user) : $query->forStaff($user);
            $file = $query->lockForUpdate()->findOrFail($id);
            abort_if($file->signed_with, 409, RecordFileController::SIGNED);
            $file->moveToTrash($user);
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

    /** @return list<string> */
    private function details(User $user): array
    {
        return $user->hasPermission(Permissions::FILES_MANAGE) ? ['account:id,name', 'account.contacts:id,name,customer_account_id', 'contacts:id,name'] : [];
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
            'link_url' => $file->link_url,
            'uploaded_at' => $file->created_at->toISOString(),
            'deleted_at' => $file->deleted_at?->toISOString(),
            'can_delete' => $user->hasPermission(Permissions::FILES_MANAGE) || ($file->customer_upload && (int) $file->uploaded_by === $user->id),
        ];

        if ($user->hasPermission(Permissions::FILES_MANAGE)) {
            $data['account'] = $file->account?->name;
            $data['customer_visible'] = $file->customer_visible;
            $data['customer_upload'] = $file->customer_upload;
            $data['shared_with'] = $file->contacts->pluck('id')->all();
            $data['contacts'] = $file->account?->contacts->map(fn (User $contact): array => ['id' => $contact->id, 'name' => $contact->name])->all() ?? [];
        }

        return $data;
    }
}
