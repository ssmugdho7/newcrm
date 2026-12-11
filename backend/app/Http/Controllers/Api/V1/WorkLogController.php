<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\WorkLogEntry;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** The daily work log: staff note what they worked on; administrators and team managers read everyone's. */
class WorkLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'from' => ['sometimes', 'date_format:Y-m-d'], 'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
            'user_id' => ['sometimes', 'nullable', 'integer'],
        ]);
        $today = CarbonImmutable::now('America/New_York');
        $from = CarbonImmutable::parse($input['from'] ?? $today->subDays(13)->toDateString());
        $to = CarbonImmutable::parse($input['to'] ?? $today->toDateString());
        $to = $to->greaterThan($from->addDays(92)) ? $from->addDays(92) : $to;
        // Managers pass an empty user_id to see everyone; without one they see their own log.
        $person = WorkLogEntry::seesEveryone($user) ? (array_key_exists('user_id', $input) ? $input['user_id'] : $user->id) : $user->id;
        $entries = WorkLogEntry::query()->visibleTo($user)->with('user:id,name')
            ->when($person, fn ($query) => $query->where('user_id', $person))
            ->whereBetween('worked_on', [$from->toDateString(), $to->toDateString()])
            ->orderByDesc('worked_on')->orderByDesc('id')->limit(500)->get();

        return response()->json([
            'data' => $entries->map(fn (WorkLogEntry $entry) => $this->present($entry, $user)),
            'meta' => ['from' => $from->toDateString(), 'to' => $to->toDateString(), 'user_id' => $person ? (int) $person : null,
                'minutes' => (int) $entries->sum('minutes'), 'categories' => WorkLogEntry::CATEGORIES,
                'sees_everyone' => WorkLogEntry::seesEveryone($user)],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $entry = new WorkLogEntry($this->validated($request));
        $entry->user_id = $user->id;
        $entry->save();

        return response()->json(['data' => $this->present($entry->load('user:id,name'), $user)], 201);
    }

    public function update(Request $request, int $entry): JsonResponse
    {
        $user = $this->staff($request);
        $input = $this->validated($request);
        $record = DB::transaction(function () use ($user, $entry, $input): WorkLogEntry {
            $record = WorkLogEntry::query()->visibleTo($user)->lockForUpdate()->findOrFail($entry);
            abort_unless($record->canChange($user), 403);
            $record->update($input);

            return $record;
        });

        return response()->json(['data' => $this->present($record->load('user:id,name'), $user)]);
    }

    public function destroy(Request $request, int $entry): Response
    {
        $user = $this->staff($request);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record = WorkLogEntry::query()->visibleTo($user)->findOrFail($entry);
        abort_unless($record->canChange($user), 403);
        $record->delete();

        return response()->noContent();
    }

    private function staff(Request $request): User
    {
        abort_unless($request->user()->isStaff(), 403);

        return $request->user();
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'worked_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.CarbonImmutable::now('America/New_York')->addDay()->toDateString(), 'after:2000-01-01'],
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'minutes' => ['nullable', 'integer', 'min:0', 'max:1440'],
            'category' => ['required', Rule::in(array_keys(WorkLogEntry::CATEGORIES))],
        ]);
    }

    private function present(WorkLogEntry $entry, User $viewer): array
    {
        return ['id' => $entry->id, 'worked_on' => $entry->worked_on->toDateString(), 'title' => $entry->title, 'description' => $entry->description,
            'minutes' => $entry->minutes, 'category' => $entry->category, 'user' => ['id' => $entry->user->id, 'name' => $entry->user->name],
            'can_change' => $entry->canChange($viewer)];
    }
}
