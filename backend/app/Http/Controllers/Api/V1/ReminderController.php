<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Reminder;
use App\Models\User;
use App\Support\AssignableStaff;
use App\Support\RecordSubject;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Follow-up reminders on leads, customers, projects and tasks. A reminder
 * belongs to the person it reminds; whoever set it can also see and change it.
 */
class ReminderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'status' => ['sometimes', Rule::in(['open', 'done'])],
            'subject_type' => ['required_with:subject_id', Rule::in(RecordSubject::TYPES)],
            'subject_id' => ['required_with:subject_type', 'integer'],
        ]);
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $query = $this->mine($user)->with('user:id,name', 'creator:id,name');
        if (isset($input['subject_type'])) {
            RecordSubject::resolve($user, $input['subject_type'], (int) $input['subject_id']);
            $query->where('subject_type', $input['subject_type'])->where('subject_id', $input['subject_id']);
        }
        if (($input['status'] ?? 'open') === 'done') {
            $query->whereNotNull('done_at')->latest('done_at');
        } else {
            $query->whereNull('done_at')->orderBy('remind_at')->orderBy('id');
        }
        $rows = $query->limit(100)->get();

        return response()->json(['data' => $this->presentMany($rows, $user)]);
    }

    /** One reminder for each person chosen (yourself when nobody is), so each ticks off their own. */
    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'subject_type' => ['required', Rule::in(RecordSubject::TYPES)],
            'subject_id' => ['required', 'integer'],
            'remind_at' => ['required', 'date'],
            'note' => ['required', 'string', 'max:500'],
            'user_id' => ['sometimes', 'integer', AssignableStaff::exists()],
            ...AssignableStaff::rules('user_ids'),
        ]);
        $user = $request->user();
        $subject = RecordSubject::resolve($user, $input['subject_type'], (int) $input['subject_id']);
        $chosen = ($input['user_ids'] ?? []) ?: [$input['user_id'] ?? $user->id];
        $people = User::query()->whereIn('id', $chosen)->orderBy('name')->get();
        $people->each(fn (User $person) => $this->ensureTargetCanSee($person, $subject, isset($input['user_ids']) ? 'user_ids' : 'user_id'));
        $remindAt = $this->remindAt($input['remind_at']);

        $reminders = DB::transaction(fn () => $people->map(function (User $person) use ($user, $subject, $remindAt, $input): Reminder {
            $reminder = new Reminder;
            $reminder->forceFill([
                'user_id' => $person->id,
                'created_by' => $user->id,
                'subject_type' => $subject->type,
                'subject_id' => $subject->record->getKey(),
                'remind_at' => $remindAt,
                'note' => trim($input['note']),
            ])->save();

            return $reminder->load('user:id,name', 'creator:id,name');
        }));

        return response()->json(['data' => $this->presentMany($reminders->toBase(), $user)[0], 'meta' => ['created' => $reminders->count()]], 201);
    }

    public function update(Request $request, int $reminder): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'done' => ['sometimes', 'boolean'],
            'remind_at' => ['sometimes', 'date'],
            'note' => ['sometimes', 'required', 'string', 'max:500'],
        ]);
        $user = $request->user();
        $record = DB::transaction(function () use ($user, $reminder, $input): Reminder {
            $record = $this->mine($user)->lockForUpdate()->findOrFail($reminder);
            if (array_key_exists('done', $input)) {
                $record->done_at = $input['done'] ? ($record->done_at ?? now()) : null;
            }
            if (isset($input['remind_at'])) {
                $record->remind_at = $this->remindAt($input['remind_at']);
                $record->notified_at = null;
            }
            if (isset($input['note'])) {
                $record->note = trim($input['note']);
            }
            $record->save();

            return $record;
        });

        return response()->json(['data' => $this->presentMany(collect([$record->load('user:id,name', 'creator:id,name')]), $user)[0]]);
    }

    public function destroy(Request $request, int $reminder): Response
    {
        $this->mine($request->user())->findOrFail($reminder)->delete();

        return response()->noContent();
    }

    /** @return Builder<Reminder> */
    private function mine(User $user): Builder
    {
        abort_unless($user->isStaff(), 403);

        return Reminder::query()->where(fn (Builder $q) => $q->where('user_id', $user->id)->orWhere('created_by', $user->id));
    }

    private function ensureTargetCanSee(User $target, RecordSubject $subject, string $field): void
    {
        try {
            RecordSubject::resolve($target, $subject->type, $subject->record->getKey());
        } catch (HttpException|ModelNotFoundException) {
            throw ValidationException::withMessages([$field => "{$target->name} can't see this record."]);
        }
    }

    private function remindAt(string $value): CarbonImmutable
    {
        $at = CarbonImmutable::parse($value);
        if ($at->lessThan(now()->subMinutes(5)) || $at->greaterThan(now()->addYears(2))) {
            throw ValidationException::withMessages(['remind_at' => 'Choose a time from now up to two years ahead.']);
        }

        return $at;
    }

    /**
     * @param  Collection<int, Reminder>  $rows
     * @return list<array<string, mixed>>
     */
    private function presentMany(Collection $rows, User $viewer): array
    {
        $labels = RecordSubject::labels($rows);

        return $rows->map(fn (Reminder $r): array => [
            'id' => $r->id,
            'note' => $r->note,
            'remind_at' => $r->remind_at->toISOString(),
            'due' => $r->done_at === null && $r->remind_at->lessThanOrEqualTo(now()),
            'done' => $r->done_at !== null,
            'subject' => [
                'type' => $r->subject_type,
                'id' => $r->subject_id,
                'name' => $labels["{$r->subject_type}:{$r->subject_id}"] ?? 'Removed record',
                'url' => RecordSubject::urlFor($r->subject_type, $r->subject_id),
            ],
            'for' => $r->user ? ['id' => $r->user->id, 'name' => $r->user->name] : null,
            'set_by' => $r->creator?->name,
            'mine' => $r->user_id === $viewer->id,
        ])->values()->all();
    }
}
