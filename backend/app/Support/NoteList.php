<?php

namespace App\Support;

use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\NoteLabel;
use App\Models\Project;
use App\Models\RecordNote;
use App\Models\SalesDocument;
use App\Models\SupportTicket;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;

/** The filters and sorting of the Notes page, shared by the list and its files, and what the notes are about. */
final class NoteList
{
    public const SORTS = ['number', 'title', 'source', 'note', 'priority', 'color', 'type', 'date'];

    private const RECORDS = ['customer' => CustomerAccount::class, 'lead' => Lead::class, 'project' => Project::class, 'agreement' => Agreement::class, 'sales_document' => SalesDocument::class, 'ticket' => SupportTicket::class];

    private const PLACES = ['customer' => 'customers', 'lead' => 'leads', 'project' => 'projects', 'agreement' => 'agreements', 'sales_document' => 'sales', 'ticket' => 'support', 'staff' => 'team'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        $key = ['nullable', 'string', 'max:60', 'regex:/^[a-z0-9_]+$/'];

        return [
            'q' => ['nullable', 'string', 'max:100'],
            'source' => $key, 'type' => $key,
            'priority' => ['nullable', Rule::in(RecordNote::PRIORITIES)],
            'color' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'by' => ['nullable', 'integer', 'min:1'],
            'assigned' => ['nullable', 'integer', 'min:1'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<RecordNote>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input): void
    {
        foreach (['priority' => 'priority', 'type' => 'kind', 'by' => 'user_id', 'assigned' => 'assigned_to'] as $name => $column) {
            if (filled($input[$name] ?? null)) {
                $query->where("record_notes.{$column}", $input[$name]);
            }
        }
        if (filled($input['color'] ?? null)) {
            $query->where('color', strtoupper($input['color']));
        }
        if (isset($input['from'])) {
            $query->where('record_notes.created_at', '>=', BusinessDay::startOf($input['from']));
        }
        if (isset($input['to'])) {
            $query->where('record_notes.created_at', '<', BusinessDay::startOf(CarbonImmutable::parse($input['to'])->addDay()->toDateString()));
        }
        if (filled($input['source'] ?? null)) {
            self::source($query, $input['source']);
        }
        if (filled($input['customer'] ?? null)) {
            // On the customer, or on one of their projects, papers and tickets.
            $id = (int) $input['customer'];
            $query->where(function (Builder $any) use ($id): void {
                $any->where(fn (Builder $own) => $own->where('subject_type', 'customer')->where('subject_id', $id));
                foreach (['project', 'agreement', 'sales_document', 'ticket'] as $type) {
                    $any->orWhere(fn (Builder $about) => $about->where('subject_type', $type)->whereIn('subject_id', self::RECORDS[$type]::query()->where('customer_account_id', $id)->select('id')));
                }
            });
        }
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $any) => $any->whereLike('title', $match)->orWhereLike('body', $match));
        }
    }

    /** @param Builder<RecordNote> $query */
    private static function source(Builder $query, string $source): void
    {
        $type = RecordNote::SOURCES[$source] ?? null;
        if ($type === null) {
            $query->where('subject_type', 'other')->where('source', $source);

            return;
        }
        $query->where('subject_type', $type);
        if ($type === 'agreement' || $type === 'sales_document') {
            $query->whereIn('subject_id', self::RECORDS[$type]::query()->where('kind', $source)->select('id'));
        }
    }

    /**
     * @param  Builder<RecordNote>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $sort = $input['sort'] ?? 'date';
        $direction = $input['direction'] ?? 'desc';
        match ($sort) {
            'number' => null,
            'priority' => $query->orderByRaw("case priority when 'low' then 1 when 'medium' then 2 when 'high' then 3 else 4 end {$direction}"),
            // Notes without a title are listed by their first words, as they are shown.
            'title' => $query->orderByRaw("coalesce(title, substr(body, 1, 80)) {$direction}"),
            'note' => $query->orderByRaw("substr(body, 1, 80) {$direction}"),
            'source' => $query->orderBy('subject_type', $direction)->orderBy('source', $direction),
            default => $query->orderBy('record_notes.'.['color' => 'color', 'type' => 'kind', 'date' => 'created_at'][$sort], $direction),
        };
        $query->orderBy('record_notes.id', $sort === 'number' ? $direction : 'desc');
    }

    /**
     * What each note is about, also when that is in Trash by now.
     *
     * @param  Collection<int, RecordNote>  $notes
     * @return array<int, array{source: string, name: ?string, url: ?string}> by note
     */
    public static function about(Collection $notes, User $viewer): array
    {
        $found = [];
        $open = [];
        $reach = $notes->isEmpty() ? [] : RecordNote::openTo($viewer);
        foreach ($notes->groupBy('subject_type') as $type => $group) {
            $ids = $group->pluck('subject_id')->unique()->all();
            $open[$type] = isset($reach[$type]) ? $reach[$type]->whereKey($ids)->pluck('id')->flip() : collect();
            if ($type === 'staff') {
                $found[$type] = User::query()->whereKey($ids)->get(['id', 'name'])->keyBy('id');
            } elseif (isset(self::RECORDS[$type])) {
                $query = self::RECORDS[$type]::query();
                $found[$type] = (method_exists(self::RECORDS[$type], 'bootSoftDeletes') ? $query->withTrashed() : $query)->whereKey($ids)->get()->keyBy('id');
            }
        }

        return $notes->mapWithKeys(function (RecordNote $note) use ($found, $open): array {
            $record = $found[$note->subject_type][$note->subject_id] ?? null;
            $source = match ($note->subject_type) {
                'personal' => 'personal_note', 'other' => $note->source ?? 'personal_note',
                'agreement', 'sales_document' => $record?->kind ?? ($note->subject_type === 'agreement' ? 'contract' : 'invoice'),
                default => $note->subject_type,
            };

            return [$note->id => ['source' => $source, 'name' => $record === null ? null : self::name($note->subject_type, $record),
                'url' => $record !== null && $open[$note->subject_type]->has($note->subject_id) ? '/admin/'.self::PLACES[$note->subject_type]."/{$note->subject_id}" : null]];
        })->all();
    }

    private static function name(string $type, mixed $record): string
    {
        return match ($type) {
            'agreement', 'sales_document' => trim($record->number().' · '.$record->title, ' ·'),
            'ticket' => "#{$record->id} {$record->subject}",
            default => (string) $record->name,
        };
    }

    /**
     * The records a note from this source can be about, for the form.
     *
     * @return Collection<int, array{id: int, name: string}>
     */
    public static function choices(User $user, string $source, ?string $search, ?int $id): Collection
    {
        $type = RecordNote::SOURCES[$source] ?? null;
        $query = $type === null ? null : RecordNote::openTo($user)[$type] ?? null;
        if ($query === null) {
            return collect();
        }
        if ($type === 'staff') {
            $query->whereNull('disabled_at');
        } elseif ($type === 'agreement' || $type === 'sales_document') {
            $query->where('kind', $source);
        }
        $column = ['agreement' => 'title', 'sales_document' => 'title', 'ticket' => 'subject'][$type] ?? 'name';
        if (filled($search)) {
            $query->where(fn (Builder $any) => $any->whereLike($column, "%{$search}%")->when(in_array($type, ['agreement', 'sales_document'], true), fn (Builder $q) => $q->orWhereLike('number', "%{$search}%"))
                ->when(ctype_digit((string) $search), fn (Builder $q) => $q->orWhere('id', (int) $search)));
        }
        if ($id !== null) {
            $query->whereKey($id);
        }
        in_array($type, ['agreement', 'sales_document', 'ticket'], true) ? $query->latest('id') : $query->orderBy($column);

        return $query->limit(50)->get()->map(fn ($record): array => ['id' => $record->id, 'name' => self::name($type, $record)]);
    }

    /** @return array<string, mixed> */
    public static function label(string $kind, string $key, Collection $book): array
    {
        $label = $book->get($kind)?->get($key);

        return ['key' => $key, 'name' => $label instanceof NoteLabel ? $label->name : ucfirst(str_replace('_', ' ', $key)), 'color' => $label instanceof NoteLabel ? $label->color : '#555555'];
    }
}
