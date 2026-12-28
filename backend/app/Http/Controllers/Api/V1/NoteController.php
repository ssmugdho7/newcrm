<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\CrmSetting;
use App\Models\CustomerFile;
use App\Models\NoteLabel;
use App\Models\ProjectActivity;
use App\Models\RecordNote;
use App\Models\User;
use App\Support\CsvFile;
use App\Support\CsvTable;
use App\Support\NoteFiles;
use App\Support\NoteList;
use App\Support\Phrases;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The Notes page (the legacy Notes module): every note this person may read in one list, whatever it was written on.
 * The author and administrators change and delete a note; a private one is only for its author and whoever it is assigned to.
 */
class NoteController extends Controller
{
    public const MAX_ROWS = 1000;

    private const EXPORT_LIMIT = 5000;

    private const BODY_LIMIT = 20000;

    private const COLOR = ['regex:/^#[0-9a-fA-F]{6}$/'];

    private const RELATIONS = ['author:id,name', 'assignee:id,name', 'files:id,record_note_id,name'];

    /** Column headings we recognise, lower-cased: those of the legacy sample file, and plain ones. */
    private const HEADINGS = [
        'title' => 'title', 'rel_type' => 'source', 'source' => 'source', 'rel_id' => 'record', 'note_type' => 'type', 'type' => 'type', 'description' => 'body', 'note' => 'body', 'body' => 'body',
        'priority' => 'priority', 'note_color' => 'color', 'color' => 'color', 'note_visibility' => 'visibility', 'visibility' => 'visibility', 'assigned_staff_id' => 'assigned',
    ];

    /** What the form and the filters offer. */
    public function setup(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $book = NoteLabel::book();
        $list = fn (string $kind) => collect($book->get($kind))->values()->map(fn (NoteLabel $label): array => $label->only(['id', 'key', 'name', 'color', 'active', 'system']) + [
            // Whether notes from this source are about a record.
            ...($kind === 'source' ? ['records' => ! in_array(RecordNote::SOURCES[$label->key] ?? 'personal', ['personal'], true)] : []),
        ]);

        return response()->json(['data' => ['sources' => $list('source'), 'types' => $list('type'), 'default_color' => RecordNote::defaultColor(),
            'staff' => $this->staff()->sortBy('name', SORT_NATURAL | SORT_FLAG_CASE)->values()->map->only(['id', 'name'])]]);
    }

    public function records(Request $request, string $source): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['q' => ['nullable', 'string', 'max:100'], 'id' => ['nullable', 'integer', 'min:1']]);

        return response()->json(['data' => NoteList::choices($request->user(), $source, $input['q'] ?? null, isset($input['id']) ? (int) $input['id'] : null)]);
    }

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(NoteList::rules() + ['page' => ['nullable', 'integer', 'min:1'], 'per_page' => ['nullable', 'integer', 'between:1,500']]);
        $query = $this->query($request->user());
        NoteList::apply($query, $input);
        NoteList::sort($query, $input);
        $page = $query->paginate((int) ($input['per_page'] ?? 25));

        return response()->json(['data' => $this->present(collect($page->items()), $request->user()), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]]);
    }

    public function show(Request $request, int $note): JsonResponse
    {
        return $this->one($this->find($request->user(), $note), $request->user());
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $note = new RecordNote;
        $note->user_id = $request->user()->id;
        $this->save($request, $note, $request->validate($this->rules(null)));

        return $this->one($note, $request->user())->setStatusCode(201);
    }

    public function update(Request $request, int $note): JsonResponse
    {
        $record = $this->mine($request->user(), $note);
        $this->save($request, $record, $request->validate($this->rules($record)));

        return $this->one($record, $request->user());
    }

    public function destroy(Request $request, int $note): Response
    {
        $record = $this->find($request->user(), $note);
        abort_unless($record->deletableBy($request->user()), 403);
        $request->validate(['confirmation' => ['required', Rule::in(['DELETE'])]]);
        $record->moveToTrash($request->user());

        return response()->noContent();
    }

    /** Moves many notes to Trash. Those of others stay, and are counted. */
    public function bulk(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['ids' => ['required', 'array', 'list', 'max:500'], 'ids.*' => ['integer', 'distinct'], 'confirmation' => ['required', Rule::in(['DELETE'])]]);
        $user = $request->user();
        [$go, $stay] = $this->query($user)->whereKey($input['ids'])->get()->partition(fn (RecordNote $note): bool => $note->deletableBy($user));
        DB::transaction(fn () => $go->each(fn (RecordNote $note) => $note->moveToTrash($user)));

        return response()->json(['data' => ['changed' => $go->count(), 'kept' => $stay->count()]]);
    }

    /** Makes the private link, or gives the one there is. */
    public function share(Request $request, int $note): JsonResponse
    {
        $record = $this->mine($request->user(), $note);
        $record->public_token ??= bin2hex(random_bytes(24));
        $record->save();

        return $this->one($record, $request->user());
    }

    /** From now on the link opens nothing. */
    public function unshare(Request $request, int $note): JsonResponse
    {
        $record = $this->mine($request->user(), $note);
        $record->public_token = null;
        $record->save();

        return $this->one($record, $request->user());
    }

    /** What somebody without an account sees with the link: the note, and nothing about the CRM around it. */
    public function shared(string $token): JsonResponse
    {
        $note = RecordNote::query()->where('public_token', $token)->firstOrFail();

        return response()->json(['data' => ['title' => $note->heading(), 'color' => $note->color, 'html' => $note->html(), 'created_at' => $note->created_at->toISOString()]]);
    }

    /** The chosen notes, or all those in the list with the filters that are on, as a CSV, Excel or PDF file. */
    public function export(Request $request): Response
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(NoteList::rules() + ['format' => ['required', Rule::in(['csv', 'xlsx', 'pdf'])], 'ids' => ['sometimes', 'array', 'list', 'max:500'], 'ids.*' => ['integer']]);
        $query = $this->query($request->user());
        NoteList::apply($query, $input);
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        NoteList::sort($query, $input);
        $rows = $this->present($query->limit(self::EXPORT_LIMIT)->get(), $request->user());
        if ($input['format'] === 'pdf') {
            return NoteFiles::pdf($rows);
        }
        // The first columns are those of the sample file, so an exported file can be imported again.
        $lines = [['title', 'rel_type', 'rel_id', 'note_type', 'description', 'priority', 'note_color', 'note_visibility', 'assigned_staff_id', 'id', 'related_record', 'assigned_to', 'attachment', 'created_by', 'created_at'],
            ...array_map(fn (array $row): array => [$row['title'], $row['source']['key'], $row['record_id'], $row['type']['key'], $row['body'], $row['priority'], $row['color'], $row['private'] ? 'personal' : 'normal', $row['assigned_to']['id'] ?? null,
                $row['id'], $row['related']['name'] ?? null, $row['assigned_to']['name'] ?? null, implode(', ', array_column($row['files'], 'name')), $row['by'], substr($row['created_at'], 0, 16)], $rows)];

        return $input['format'] === 'csv' ? CsvFile::download('notes', $lines) : NoteFiles::xlsx($lines);
    }

    /** Reads a spreadsheet saved as CSV. With dry_run it only says what would be added. A row without text, or about a record that isn't there, is skipped. */
    public function import(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate(['file' => ['required', 'file', 'max:2048', 'mimetypes:text/plain,text/csv,text/html,application/csv,application/vnd.ms-excel'], 'dry_run' => ['sometimes', 'boolean']]);
        [$columns, $rows] = CsvTable::read($request->file('file')->getRealPath(), self::HEADINGS, self::MAX_ROWS);
        abort_unless(in_array('body', $columns, true), 422, 'The file needs a column named description.');
        abort_if(count($rows) > self::MAX_ROWS, 422, 'Import up to 1,000 notes at a time.');
        [$sources, $types] = [NoteLabel::keys('source'), NoteLabel::keys('type')];
        $staff = $this->staff()->pluck('id')->flip();
        [$ready, $skipped] = [[], []];
        foreach ($rows as $line => $cells) {
            $row = CsvTable::values($columns, $cells);
            if ($row === []) {
                continue;
            }
            $note = new RecordNote;
            $note->write($row['body'] ?? '');
            $source = in_array($row['source'] ?? '', $sources, true) ? $row['source'] : 'personal_note';
            $about = $this->about($user, $source, (int) ($row['record'] ?? 0), $note);
            $error = match (true) {
                $note->body === '' => 'It has no text.',
                mb_strlen($note->body) > self::BODY_LIMIT => 'It is too long.',
                $about === null => 'The record it is about was not found.',
                default => null,
            };
            if ($error !== null) {
                $skipped[] = ['row' => $line, 'name' => Str::limit($row['title'] ?? $note->body, 60), 'reason' => Phrases::error($error)];

                continue;
            }
            $priority = Str::lower($row['priority'] ?? '');
            $assigned = (int) ($row['assigned'] ?? 0);
            $ready[] = $note->forceFill($about + [
                'user_id' => $user->id, 'title' => isset($row['title']) ? Str::limit($row['title'], 188) : null, 'kind' => in_array($row['type'] ?? '', $types, true) ? $row['type'] : 'general',
                'priority' => in_array($priority, RecordNote::PRIORITIES, true) ? $priority : 'medium', 'color' => preg_match('/^#[0-9a-f]{6}$/i', $row['color'] ?? '') === 1 ? strtoupper($row['color']) : RecordNote::defaultColor(),
                'assigned_to' => $staff->has($assigned) ? $assigned : null, 'is_private' => $source === 'personal_note' || in_array(RecordNote::PRIVATE, [$row['type'] ?? '', Str::lower($row['visibility'] ?? '')], true) || Str::lower($row['visibility'] ?? '') === 'personal',
            ]);
        }
        $save = ! ($input['dry_run'] ?? false);
        if ($save) {
            DB::transaction(fn () => array_map(fn (RecordNote $note) => $note->save(), $ready));
        }

        return response()->json(['data' => ['dry_run' => ! $save, 'ready' => count($ready), 'created' => $save ? count($ready) : 0,
            'skipped' => array_slice($skipped, 0, 200), 'skipped_count' => count($skipped), 'columns' => array_values(array_unique(array_filter($columns)))]]);
    }

    /* ---------- Settings, for administrators ---------- */

    public function color(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        CrmSetting::write(RecordNote::COLOR_SETTING, strtoupper($request->validate(['color' => ['required', ...self::COLOR]])['color']), $request->user()->id);

        return $this->setup($request);
    }

    public function label(Request $request, string $kind, ?int $label = null): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = $label === null ? new NoteLabel(['kind' => $kind]) : NoteLabel::query()->where('kind', $kind)->findOrFail($label);
        $new = $label === null;
        $input = $request->validate(['name' => [$new ? 'required' : 'sometimes', 'string', 'max:100'], 'key' => ['sometimes', 'nullable', 'string', 'max:60'], 'color' => [$new ? 'required' : 'sometimes', ...self::COLOR], 'active' => ['sometimes', 'boolean']]);
        // The key of what came with the module stays: notes are found by it.
        $key = $record->system ? $record->key : (Str::slug(($input['key'] ?? null) ?: ($record->key ?? $input['name']), '_') ?: Str::lower(Str::random(8)));
        if (NoteLabel::query()->where('kind', $kind)->where('key', $key)->whereKeyNot($record->id ?? 0)->exists()) {
            throw ValidationException::withMessages(['key' => 'This key is already used.']);
        }
        DB::transaction(function () use ($record, $input, $key, $kind, $new): void {
            if (! $new && $record->key !== $key) {
                $column = $kind === 'source' ? 'source' : 'kind';
                RecordNote::withTrashed()->where($column, $record->key)->toBase()->update([$column => $key]);
            }
            $record->fill(['key' => $key] + (isset($input['color']) ? ['color' => strtoupper($input['color'])] : []) + $input);
            $record->position = $new ? (int) NoteLabel::query()->where('kind', $kind)->max('position') + 1 : $record->position;
            $record->save();
        });

        return $this->setup($request)->setStatusCode($new ? 201 : 200);
    }

    /** What came with the module is switched off instead of deleted. */
    public function removeLabel(Request $request, string $kind, int $label): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = NoteLabel::query()->where('kind', $kind)->findOrFail($label);
        $record->system ? $record->update(['active' => false]) : $record->delete();

        return $this->setup($request);
    }

    /* ---------- */

    /** @return Builder<RecordNote> */
    private function query(User $user): Builder
    {
        return RecordNote::query()->visibleTo($user)->with(self::RELATIONS);
    }

    private function find(User $user, int $id): RecordNote
    {
        abort_unless($user->isStaff(), 403);

        return $this->query($user)->findOrFail($id);
    }

    private function mine(User $user, int $id): RecordNote
    {
        $note = $this->find($user, $id);
        abort_unless($note->editableBy($user), 403);

        return $note;
    }

    /** @return Collection<int, User> */
    private function staff(): Collection
    {
        return User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->whereNull('disabled_at')->get(['id', 'name']);
    }

    /** @return array<string, mixed> */
    private function rules(?RecordNote $note): array
    {
        $need = $note === null ? ['required'] : ['sometimes', 'required'];
        $now = $note === null ? null : NoteList::about(collect([$note]), request()->user())[$note->id]['source'];

        return [
            'title' => [...$need, 'string', 'max:191'],
            'body' => [...$need, 'string', 'max:200000'],
            'source' => [...$need, Rule::in(NoteLabel::keys('source', $now))],
            'record_id' => ['nullable', 'integer', 'min:1'],
            'type' => ['sometimes', 'required', Rule::in(NoteLabel::keys('type', $note?->kind))],
            'priority' => ['sometimes', 'required', Rule::in(RecordNote::PRIORITIES)],
            'color' => ['sometimes', 'nullable', ...self::COLOR],
            'private' => ['sometimes', 'boolean'],
            // Somebody who left the team stays on the notes they had.
            'assigned_to' => ['sometimes', 'nullable', 'integer', Rule::in([...$this->staff()->pluck('id'), ...array_filter([$note?->assigned_to])])],
        ];
    }

    /** @param array<string, mixed> $input */
    private function save(Request $request, RecordNote $note, array $input): void
    {
        $user = $request->user();
        $new = ! $note->exists;
        if (isset($input['body']) && ($new || $input['body'] !== $note->html())) {
            $note->write($input['body']);
            if ($note->body === '' || mb_strlen($note->body) > self::BODY_LIMIT) {
                throw ValidationException::withMessages(['body' => $note->body === '' ? 'Write something first.' : 'This note is too long.']);
            }
        }
        if (isset($input['source'])) {
            $about = $this->about($user, $input['source'], (int) ($input['record_id'] ?? 0), $note);
            if ($about === null) {
                throw ValidationException::withMessages(['record_id' => 'Choose what the note is about.']);
            }
            $note->forceFill($about);
        }
        $note->forceFill(array_filter(['title' => $input['title'] ?? null, 'kind' => $input['type'] ?? null, 'priority' => $input['priority'] ?? null, 'color' => isset($input['color']) ? strtoupper($input['color']) : null], fn ($value) => $value !== null));
        $note->is_private = $note->subject_type === 'personal' || $note->kind === RecordNote::PRIVATE || (bool) ($input['private'] ?? $note->is_private ?? false);
        if (array_key_exists('assigned_to', $input)) {
            $note->assigned_to = $input['assigned_to'];
        }
        if (! $new && $note->isDirty(['title', 'body', 'body_html'])) {
            $note->edited_at = now();
        }
        $given = $note->assigned_to !== null && ($new || $note->isDirty('assigned_to'));
        DB::transaction(function () use ($note, $user, $new, $given): void {
            $note->save();
            if ($given) {
                CrmNotification::send([$note->assigned_to], $user, 'note.assigned', "{$user->name} gave you a note", $note->heading(), "/admin/notes/{$note->id}");
            }
            if ($new && $note->subject_type === 'project' && ! $note->is_private) {
                ProjectActivity::record($note->subject_id, $user, 'note.added', 'added a note'.($note->title ? ": {$note->title}" : ''));
            }
        });
        $note->load(self::RELATIONS);
    }

    /**
     * What a note is about: a record this person may open (or the one it was about already), or nothing in particular.
     *
     * @return array{subject_type: string, subject_id: int, source: ?string}|null null when there is no such record
     */
    private function about(User $user, string $source, int $id, RecordNote $note): ?array
    {
        $type = RecordNote::SOURCES[$source] ?? 'other';
        if ($type === 'personal') {
            return ['subject_type' => 'personal', 'subject_id' => $note->user_id ?? $user->id, 'source' => null];
        }
        if ($type === 'other') {
            return ['subject_type' => 'other', 'subject_id' => 0, 'source' => $source];
        }
        $same = $note->exists && $note->subject_type === $type && $note->subject_id === $id;

        return $id > 0 && ($same || NoteList::choices($user, $source, null, $id)->isNotEmpty()) ? ['subject_type' => $type, 'subject_id' => $id, 'source' => null] : null;
    }

    private function one(RecordNote $note, User $viewer): JsonResponse
    {
        $note->loadMissing(self::RELATIONS);

        return response()->json(['data' => $this->present(collect([$note]), $viewer)[0]]);
    }

    /**
     * @param  Collection<int, RecordNote>  $notes
     * @return list<array<string, mixed>>
     */
    private function present(Collection $notes, User $viewer): array
    {
        $about = NoteList::about($notes, $viewer);
        $book = NoteLabel::book();
        $person = fn (?User $user): ?array => $user?->only(['id', 'name']);

        return $notes->values()->map(fn (RecordNote $note): array => [
            'id' => $note->id,
            'title' => $note->heading(),
            'named' => filled($note->title),
            'source' => NoteList::label('source', $about[$note->id]['source'], $book),
            'record_id' => in_array($note->subject_type, ['personal', 'other'], true) ? null : $note->subject_id,
            'related' => $about[$note->id]['name'] === null ? null : ['name' => $about[$note->id]['name'], 'url' => $about[$note->id]['url']],
            'type' => NoteList::label('type', $note->kind, $book),
            'body' => $note->body,
            'html' => $note->html(),
            'priority' => $note->priority,
            'color' => $note->color,
            'private' => $note->is_private,
            'pinned' => $note->is_pinned,
            'by' => $note->author?->name,
            'assigned_to' => $person($note->assignee),
            'files' => $note->files->map(fn (CustomerFile $file): array => $file->only(['id', 'name']))->all(),
            'created_at' => $note->created_at->toISOString(),
            'edited_at' => $note->edited_at?->toISOString(),
            'link' => $note->public_token !== null && $note->editableBy($viewer) ? "/note/{$note->public_token}" : null,
            'can_edit' => $note->editableBy($viewer),
            'can_delete' => $note->deletableBy($viewer),
        ])->all();
    }
}
