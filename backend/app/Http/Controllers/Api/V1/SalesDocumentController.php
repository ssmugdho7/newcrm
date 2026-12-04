<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\SalesDocumentResource;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SalesDocumentController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize(Permissions::SALES_MANAGE);

        return $this->listing($request, $this->summaryQuery(), SalesDocument::STATUSES);
    }

    public function show(int $document): SalesDocumentResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);

        return new SalesDocumentResource(SalesDocument::with('customerAccount:id,name')->findOrFail($document));
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->draftRules() + [
            'customer_account_id' => ['required', 'integer', 'exists:customer_accounts,id'],
            'kind' => ['required', 'string', Rule::in(SalesDocument::KINDS)],
        ]);
        $document = new SalesDocument;
        $document->forceFill($this->draftValues($input) + [
            'customer_account_id' => $input['customer_account_id'],
            'created_by' => $request->user()->id,
            'kind' => $input['kind'],
            'status' => 'draft',
            'revision' => 1,
        ])->save();

        return (new SalesDocumentResource($document))->response()->setStatusCode(201);
    }

    public function update(Request $request, int $document): SalesDocumentResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->draftRules() + ['revision' => ['required', 'integer', 'min:1']]);
        $values = $this->draftValues($input);
        $updated = DB::transaction(function () use ($document, $input, $values): SalesDocument {
            $record = $this->lockRevision($document, (int) $input['revision']);
            abort_unless($record->status === 'draft', 409, 'Only a draft can be edited.');
            $record->forceFill($values + ['revision' => $record->revision + 1])->save();

            return $record;
        }, 3);

        return new SalesDocumentResource($updated);
    }

    public function transition(Request $request, int $document): SalesDocumentResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'action' => ['required', 'string', Rule::in(['publish', 'void'])],
        ]);
        $updated = DB::transaction(function () use ($document, $input): SalesDocument {
            $record = $this->lockRevision($document, (int) $input['revision']);
            $publish = $input['action'] === 'publish';
            abort_unless($record->status === ($publish ? 'draft' : 'published'), 409, 'This document cannot make that status change.');
            $record->forceFill([
                'status' => $publish ? 'published' : 'void',
                $publish ? 'published_at' : 'voided_at' => now(),
                'revision' => $record->revision + 1,
            ])->save();

            return $record;
        }, 3);

        return new SalesDocumentResource($updated);
    }

    public function destroy(Request $request, int $document): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to move this draft to Trash.']);
        }
        DB::transaction(function () use ($request, $document, $input): void {
            $record = $this->lockRevision($document, (int) $input['revision']);
            abort_unless($record->status === 'draft', 409, 'Only drafts can move to Trash.');
            $record->forceFill(['revision' => $record->revision + 1]);
            $record->moveToTrash($request->user());
        }, 3);

        return response()->noContent();
    }

    public function portalIndex(Request $request): AnonymousResourceCollection
    {
        return $this->listing($request, $this->customerScope($this->summaryQuery(), $request->user()), ['published', 'void']);
    }

    public function portalShow(Request $request, int $document): SalesDocumentResource
    {
        return new SalesDocumentResource($this->customerScope(SalesDocument::query(), $request->user())->findOrFail($document));
    }

    private function customerScope(Builder $query, User $user): Builder
    {
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);

        return $query->where('customer_account_id', $user->customer_account_id)->whereIn('status', ['published', 'void']);
    }

    private function summaryQuery(): Builder
    {
        return SalesDocument::query()->select([
            'id', 'kind', 'status', 'title', 'total_cents', 'customer_account_id', 'revision', 'published_at', 'voided_at',
        ])->with('customerAccount:id,name');
    }

    private function listing(Request $request, Builder $query, array $statuses): AnonymousResourceCollection
    {
        $input = $request->validate([
            'kind' => ['nullable', 'string', Rule::in(SalesDocument::KINDS)],
            'status' => ['nullable', 'string', Rule::in($statuses)],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        foreach (['kind', 'status'] as $filter) {
            if (isset($input[$filter])) {
                $query->where($filter, $input[$filter]);
            }
        }

        return SalesDocumentResource::collection($query->latest('id')->paginate(20)->withQueryString());
    }

    private function lockRevision(int $id, int $revision): SalesDocument
    {
        $record = SalesDocument::query()->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This document has changed. Refresh before trying again.');

        return $record;
    }

    private function draftRules(): array
    {
        return [
            'title' => ['required', 'string', 'max:180'],
            'notes' => ['nullable', 'string', 'max:3000'],
            'items' => ['required', 'list', 'array', 'min:1', 'max:40'],
            'items.*' => ['required', 'array:description,quantity,unit_cents'],
            'items.*.description' => ['required', 'string', 'max:200'],
            'items.*.quantity' => ['required', 'integer', 'between:1,100000'],
            'items.*.unit_cents' => ['required', 'integer', 'between:0,1000000000'],
        ];
    }

    private function draftValues(array $input): array
    {
        $total = 0;
        $items = [];
        foreach ($input['items'] as $item) {
            $quantity = (int) $item['quantity'];
            $unit = (int) $item['unit_cents'];
            $total += $quantity * $unit;
            $items[] = ['description' => $item['description'], 'quantity' => $quantity, 'unit_cents' => $unit];
        }
        if ($total > 100_000_000_000) {
            throw ValidationException::withMessages(['items' => 'The total exceeds the document limit.']);
        }

        return ['title' => $input['title'], 'notes' => $input['notes'] ?? null, 'items' => $items, 'total_cents' => $total];
    }
}
