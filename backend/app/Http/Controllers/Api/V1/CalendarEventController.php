<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CalendarEvent;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Personal calendar events (legacy "events"). Every staff member keeps their own; a shared event shows
 * on every staff calendar. Only the owner or an administrator changes or deletes one. Customers never
 * see them.
 */
class CalendarEventController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'mine' => ['sometimes', 'boolean'],
        ]);
        $from = CarbonImmutable::parse($input['from'])->startOfDay();
        $to = CarbonImmutable::parse($input['to'])->addDay()->startOfDay();
        abort_if($from->diffInDays($to) > 62, 422, 'Choose a range of up to 62 days.');

        $query = CalendarEvent::query()->visibleTo($user)->with('user:id,name')
            ->where('starts_at', '<', $to)
            ->where(fn ($q) => $q->where('ends_at', '>=', $from)->orWhere(fn ($open) => $open->whereNull('ends_at')->where('starts_at', '>=', $from)))
            ->orderBy('starts_at')->orderBy('id');
        if ($request->boolean('mine')) {
            $query->where('user_id', $user->id);
        }

        return response()->json(['data' => $query->limit(500)->get()->map(fn (CalendarEvent $event): array => $event->present($user))]);
    }

    public function show(Request $request, int $event): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = CalendarEvent::query()->visibleTo($request->user())->with('user:id,name')->findOrFail($event);

        return response()->json(['data' => $record->present($request->user())]);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $event = new CalendarEvent($this->validated($request));
        $event->user_id = $request->user()->id;
        $event->save();

        return response()->json(['data' => $event->load('user:id,name')->present($request->user())], 201);
    }

    public function update(Request $request, int $event): JsonResponse
    {
        $record = $this->editable($request, $event);
        $record->fill($this->validated($request))->save();

        return response()->json(['data' => $record->load('user:id,name')->present($request->user())]);
    }

    public function destroy(Request $request, int $event): Response
    {
        $record = $this->editable($request, $event);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record->delete();

        return response()->noContent();
    }

    private function editable(Request $request, int $event): CalendarEvent
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = CalendarEvent::query()->visibleTo($request->user())->findOrFail($event);
        abort_unless($record->editableBy($request->user()), 403);

        return $record;
    }

    /** @return array<string, mixed> */
    private function validated(Request $request): array
    {
        $input = $request->validate([
            'title' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:5000'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'is_public' => ['sometimes', 'boolean'],
            'color' => ['nullable', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
        ]);
        $starts = CarbonImmutable::parse($input['starts_at'])->utc();
        $ends = isset($input['ends_at']) ? CarbonImmutable::parse($input['ends_at'])->utc() : null;
        if ($ends !== null && $ends->greaterThan($starts->addDays(31))) {
            throw ValidationException::withMessages(['ends_at' => 'An event can last up to 31 days.']);
        }

        return [
            'title' => trim($input['title']),
            'description' => filled($input['description'] ?? null) ? trim($input['description']) : null,
            'starts_at' => $starts,
            'ends_at' => $ends,
            'is_public' => (bool) ($input['is_public'] ?? false),
            'color' => isset($input['color']) ? strtolower($input['color']) : null,
        ];
    }
}
