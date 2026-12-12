<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Todo;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Personal to-do list (legacy "My to-do items"). Every staff member keeps their own and only sees their own.
 * Items sit in three columns (to do, in progress, done) in their own order, so the page can show a list or a board.
 */
class TodoController extends Controller
{
    /** How many finished items come back; older ones stay saved but drop off the page. */
    private const DONE_SHOWN = 100;

    public function index(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $open = Todo::query()->where('user_id', $user->id)->where('status', '!=', 'done')->orderBy('position')->orderByDesc('id')->limit(500)->get();
        $done = Todo::query()->where('user_id', $user->id)->where('status', 'done')->orderBy('position')->orderByDesc('done_at')->orderByDesc('id')->limit(self::DONE_SHOWN)->get();

        return response()->json([
            'data' => $open->concat($done)->map(fn (Todo $todo): array => $todo->present())->values(),
            'meta' => ['statuses' => Todo::STATUSES, 'done_total' => Todo::query()->where('user_id', $user->id)->where('status', 'done')->count()],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'body' => ['required', 'string', 'max:1000'],
            'status' => ['sometimes', Rule::in(array_keys(Todo::STATUSES))],
        ]);
        abort_if(Todo::query()->where('user_id', $user->id)->count() >= 5000, 422, 'Your list is full. Delete some finished items first.');
        $todo = new Todo(['body' => trim($input['body'])]);
        $todo->user_id = $user->id;
        $todo->moveTo($input['status'] ?? 'todo');
        $todo->position = $this->topOf($user, $todo->status);
        $todo->save();

        return response()->json(['data' => $todo->present()], 201);
    }

    public function update(Request $request, int $todo): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'body' => ['sometimes', 'required', 'string', 'max:1000'],
            'status' => ['sometimes', Rule::in(array_keys(Todo::STATUSES))],
        ]);
        $record = $this->own($user, $todo);
        if (array_key_exists('body', $input)) {
            $record->body = trim($input['body']);
        }
        if (isset($input['status']) && $input['status'] !== $record->status) {
            $record->moveTo($input['status']);
            $record->position = $this->topOf($user, $input['status']);
        }
        $record->save();

        return response()->json(['data' => $record->present()]);
    }

    /** Puts the given items, in this order, into one column. Used by drag and drop on the board and the list. */
    public function reorder(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'status' => ['required', Rule::in(array_keys(Todo::STATUSES))],
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
        ]);
        $ids = array_map('intval', $input['ids']);
        DB::transaction(function () use ($user, $ids, $input): void {
            $items = Todo::query()->where('user_id', $user->id)->whereIn('id', $ids)->lockForUpdate()->get()->keyBy('id');
            abort_if($items->count() !== count($ids), 404);
            foreach ($ids as $index => $id) {
                $item = $items[$id];
                $item->moveTo($input['status']);
                $item->position = $index;
                $item->save();
            }
        });

        return $this->index($request);
    }

    public function destroy(Request $request, int $todo): Response
    {
        $user = $this->staff($request);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $this->own($user, $todo)->delete();

        return response()->noContent();
    }

    private function staff(Request $request): User
    {
        abort_unless($request->user()->isStaff(), 403);

        return $request->user();
    }

    /** Someone else's item answers 404, so ids don't reveal whether it exists. */
    private function own(User $user, int $id): Todo
    {
        return Todo::query()->where('user_id', $user->id)->findOrFail($id);
    }

    private function topOf(User $user, string $status): int
    {
        $lowest = Todo::query()->where('user_id', $user->id)->where('status', $status)->min('position');

        return $lowest === null ? 0 : (int) $lowest - 1;
    }
}
