<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\ProjectActivity;
use App\Models\RecordNote;
use App\Models\User;
use App\Support\Permissions;
use App\Support\RecordSubject;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Notes on customers, projects, contracts, proposals and support tickets, for staff who can see that record, and on team members, for
 * those who manage the team. The author may keep one private. Personal notes are always private to
 * their owner.
 */
class RecordNoteController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'subject_type' => ['required', Rule::in(RecordNote::SUBJECTS)],
            'subject_id' => ['required', 'integer'],
        ]);
        $this->subject($request->user(), $input['subject_type'], (int) $input['subject_id']);
        $notes = RecordNote::query()->readableBy($request->user())
            ->where('subject_type', $input['subject_type'])->where('subject_id', $input['subject_id'])
            ->with('author:id,name')->latest('is_pinned')->latest()->latest('id')->limit(200)->get();

        return response()->json(['data' => $notes->map(fn (RecordNote $note): array => $this->present($note, $request->user()))]);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'subject_type' => ['required', Rule::in(RecordNote::SUBJECTS)],
            'subject_id' => ['required', 'integer'],
            'title' => ['nullable', 'string', 'max:191'],
            'body' => ['required', 'string', 'max:10000'],
            'private' => ['sometimes', 'boolean'],
        ]);
        [$type, $id] = $this->subject($request->user(), $input['subject_type'], (int) $input['subject_id']);
        $note = new RecordNote;
        $note->forceFill([
            'subject_type' => $type,
            'subject_id' => $id,
            'user_id' => $request->user()->id,
            'title' => filled($input['title'] ?? null) ? trim($input['title']) : null,
            'body' => trim($input['body']),
            'is_private' => $type === 'personal' || $request->boolean('private'),
            'is_pinned' => false,
        ])->save();
        if ($type === 'project' && ! $note->is_private) {
            ProjectActivity::record($note->subject_id, $request->user(), 'note.added', 'added a note'.($note->title ? ": {$note->title}" : ''));
        }

        return response()->json(['data' => $this->present($note->load('author:id,name'), $request->user())], 201);
    }

    /** The author edits the note, and so can an administrator unless it is private. Anyone who can read it may pin it. */
    public function update(Request $request, int $note): JsonResponse
    {
        $record = $this->readable($request, $note);
        $input = $request->validate([
            'title' => ['sometimes', 'nullable', 'string', 'max:191'],
            'body' => ['sometimes', 'required', 'string', 'max:10000'],
            'private' => ['sometimes', 'boolean'],
            'pinned' => ['sometimes', 'boolean'],
        ]);
        if (array_intersect(['title', 'body', 'private'], array_keys($input)) !== []) {
            abort_unless($record->editableBy($request->user()), 403);
            $record->title = array_key_exists('title', $input) ? (trim((string) $input['title']) ?: null) : $record->title;
            if (isset($input['body']) && trim($input['body']) !== $record->body) {
                // Typed here as plain text, so the formatted version no longer says the same.
                $record->body = trim($input['body']);
                $record->body_html = null;
            }
            $record->is_private = $record->subject_type === 'personal' || ($input['private'] ?? $record->is_private);
            if ($record->isDirty(['title', 'body'])) {
                $record->edited_at = now();
            }
        }
        $record->is_pinned = $input['pinned'] ?? $record->is_pinned;
        $record->save();

        return response()->json(['data' => $this->present($record->load('author:id,name'), $request->user())]);
    }

    public function destroy(Request $request, int $note): Response
    {
        $record = $this->readable($request, $note);
        abort_unless($record->deletableBy($request->user()), 403);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this note.']);
        }
        $record->moveToTrash($request->user());

        return response()->noContent();
    }

    private function readable(Request $request, int $id): RecordNote
    {
        abort_unless($request->user()->isStaff(), 403);
        $note = RecordNote::query()->readableBy($request->user())->findOrFail($id);
        $this->subject($request->user(), $note->subject_type, $note->subject_id);

        return $note;
    }

    /**
     * The note's subject, checked against what this person may see: a team member needs the team
     * grant, and personal notes are only ever the signed-in person's own.
     *
     * @return array{0: string, 1: int}
     */
    private function subject(User $user, string $type, int $id): array
    {
        if ($type === 'personal') {
            abort_unless($id === $user->id, 404);

            return [$type, $id];
        }
        if ($type === 'staff') {
            abort_unless(Gate::forUser($user)->allows(Permissions::HR_MANAGE), 403);
            $member = User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->findOrFail($id);

            return [$type, $member->id];
        }
        $subject = RecordSubject::resolve($user, $type, $id);

        return [$subject->type, (int) $subject->record->getKey()];
    }

    /** @return array<string, mixed> */
    private function present(RecordNote $note, User $viewer): array
    {
        return [
            'id' => $note->id,
            'title' => $note->title,
            'body' => $note->body,
            'color' => $note->color,
            // Written with bold, lists or links on the Notes page: changed there, so they aren't lost.
            'formatted' => $note->body_html !== null && preg_match('/<(?!\/?(?:p|br)\b)[a-z]/i', $note->body_html) === 1,
            'private' => $note->is_private,
            'pinned' => $note->is_pinned,
            'created_at' => $note->created_at->toISOString(),
            'edited_at' => $note->edited_at?->toISOString(),
            'by' => $note->author?->name,
            'can_edit' => $note->editableBy($viewer),
            'can_delete' => $note->deletableBy($viewer),
        ];
    }
}
