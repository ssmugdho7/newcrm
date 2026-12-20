<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\RecordTag;
use App\Models\StaffLink;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Links and suppliers every staff member can look up (legacy bookmarks). Anyone on staff adds one;
 * whoever added it, or an administrator, changes it. A private one answers 404 to everyone else.
 */
class StaffLinkController extends Controller
{
    private const MAX = 2000;

    public function index(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'group' => ['sometimes', 'nullable', 'string', 'max:100'],
        ]);
        $query = StaffLink::query()->visibleTo($user)->with('creator:id,name');
        if (($input['q'] ?? '') !== '' && $input['q'] !== null) {
            $like = '%'.addcslashes(trim($input['q']), '%_\\').'%';
            $query->where(function (Builder $match) use ($like): void {
                foreach (['title', 'url', 'group_name', 'phone', 'email', 'notes', 'tags'] as $column) {
                    $match->orWhereLike($column, $like);
                }
            });
        }
        if (($input['group'] ?? '') !== '' && $input['group'] !== null) {
            $query->where('group_name', $input['group']);
        }
        $links = $query->orderByRaw('CASE WHEN group_name IS NULL THEN 1 ELSE 0 END')->orderBy('group_name')->orderBy('title')->orderBy('id')->limit(self::MAX)->get();

        return response()->json([
            'data' => $links->map(fn (StaffLink $link): array => $link->present($user))->values(),
            'meta' => ['groups' => StaffLink::query()->visibleTo($user)->whereNotNull('group_name')->distinct()->orderBy('group_name')->pluck('group_name')],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        abort_if(StaffLink::query()->count() >= self::MAX, 422, 'The list is full. Delete links nobody uses first.');
        $link = new StaffLink($this->values($request));
        $link->created_by = $user->id;
        $link->save();

        return response()->json(['data' => $link->load('creator:id,name')->present($user)], 201);
    }

    public function update(Request $request, int $link): JsonResponse
    {
        $user = $this->staff($request);
        $record = $this->editable($user, $link);
        $values = $this->values($request);
        // Making someone else's link private would hide it from the person who made the change.
        if ((int) $record->created_by !== $user->id) {
            unset($values['is_private']);
        }
        $record->update($values);

        return response()->json(['data' => $record->load('creator:id,name')->present($user)]);
    }

    public function destroy(Request $request, int $link): Response
    {
        $user = $this->staff($request);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $this->editable($user, $link)->delete();

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function values(Request $request): array
    {
        $input = $request->validate([
            'title' => ['required', 'string', 'max:150'],
            'url' => ['nullable', 'string', 'max:2000'],
            'group' => ['nullable', 'string', 'max:100'],
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:254'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'tags' => ['sometimes', 'array', 'max:'.RecordTag::MAX],
            'tags.*' => ['string', 'max:40'],
            'is_private' => ['sometimes', 'boolean'],
        ]);
        $url = StaffLink::address($input['url'] ?? null);
        if ($url === null && trim((string) ($input['url'] ?? '')) !== '') {
            throw ValidationException::withMessages(['url' => 'Enter a web address such as homedepot.com, or leave it empty.']);
        }
        if ($url === null && blank($input['phone'] ?? null) && blank($input['email'] ?? null) && blank($input['notes'] ?? null)) {
            throw ValidationException::withMessages(['url' => 'Add a web address, a phone number, an email or a note.']);
        }
        $text = fn (string $key): ?string => trim((string) ($input[$key] ?? '')) ?: null;

        return [
            'title' => trim($input['title']), 'url' => $url, 'group_name' => $text('group'), 'phone' => $text('phone'),
            'email' => $text('email'), 'notes' => $text('notes'), 'tags' => RecordTag::clean($input['tags'] ?? []),
            'is_private' => $request->boolean('is_private'),
        ];
    }

    private function staff(Request $request): User
    {
        abort_unless($request->user()->isStaff(), 403);

        return $request->user();
    }

    private function editable(User $user, int $id): StaffLink
    {
        $record = StaffLink::query()->visibleTo($user)->findOrFail($id);
        abort_unless($record->editableBy($user), 403, 'Only the person who added this link or an administrator can change it.');

        return $record;
    }
}
