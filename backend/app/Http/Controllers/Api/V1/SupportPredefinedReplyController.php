<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SupportPredefinedReply;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Saved replies for support tickets. Every staff member can search and use them while answering;
 * only administrators add, change or delete them, as with support departments and in the legacy CRM.
 */
class SupportPredefinedReplyController extends Controller
{
    /** Searches names first, then text. ?q= matches every word; 25 per page. */
    public function index(Request $request): JsonResponse
    {
        $this->staffOnly($request);
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = SupportPredefinedReply::query();
        $words = array_slice(array_filter(preg_split('/\s+/u', trim((string) ($input['q'] ?? ''))) ?: []), 0, 6);
        foreach ($words as $word) {
            $like = '%'.addcslashes($word, '\\%_').'%';
            $query->where(fn ($inner) => $inner->where('name', 'like', $like)->orWhere('message', 'like', $like));
        }
        if ($words !== []) {
            $first = '%'.addcslashes($words[0], '\\%_').'%';
            $query->orderByRaw('case when name like ? then 0 else 1 end', [$first]);
        }
        $page = $query->orderBy('name')->orderBy('id')->paginate(25)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (SupportPredefinedReply $reply) => $this->present($reply))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
            'can_manage' => Gate::allows('manage-crm'),
        ]);
    }

    public function show(Request $request, SupportPredefinedReply $reply): JsonResponse
    {
        $this->staffOnly($request);

        return response()->json(['data' => $this->present($reply)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $reply = SupportPredefinedReply::query()->create($this->input($request) + ['created_by' => $request->user()->id, 'updated_by' => $request->user()->id]);

        return response()->json(['data' => $this->present($reply)], 201);
    }

    public function update(Request $request, SupportPredefinedReply $reply): JsonResponse
    {
        Gate::authorize('manage-crm');
        $reply->update($this->input($request) + ['updated_by' => $request->user()->id]);

        return response()->json(['data' => $this->present($reply)]);
    }

    public function destroy(Request $request, SupportPredefinedReply $reply): Response
    {
        Gate::authorize('manage-crm');
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $reply->delete();

        return response()->noContent();
    }

    private function staffOnly(Request $request): void
    {
        abort_unless($request->user()->isStaff(), 403);
    }

    /** @return array{name: string, message: string} */
    private function input(Request $request): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            // The same limit as a ticket reply, so an inserted reply can always be sent.
            'message' => ['required', 'string', 'max:10000'],
        ]);

        return ['name' => trim($input['name']), 'message' => trim(str_replace("\r\n", "\n", $input['message']))];
    }

    /** @return array<string, mixed> */
    private function present(SupportPredefinedReply $reply): array
    {
        return [
            'id' => $reply->id,
            'name' => $reply->name,
            'message' => $reply->message,
            'updated_at' => $reply->updated_at?->toIso8601String(),
        ];
    }
}
