<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\StaffActiveDay;
use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Active time in the CRM. An open staff page reports about once a minute whether its person is using it.
 * Only totals per day are kept: no pages, addresses or devices. Team managers see everyone, others themselves.
 */
class StaffActivityController extends Controller
{
    private const ZONE = 'America/New_York';

    /** Longest gap between two reports that still counts, so a closed laptop adds nothing. */
    private const MAX_GAP = 90;

    public function heartbeat(Request $request): Response
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate(['active' => ['required', 'boolean']]);
        $day = CarbonImmutable::now(self::ZONE)->toDateString();
        StaffActiveDay::query()->insertOrIgnore(['user_id' => $user->id, 'day' => $day]);
        DB::transaction(function () use ($user, $input, $day): void {
            // One locked row per person and day, so several open tabs never count the same minute twice.
            $row = StaffActiveDay::query()->where('user_id', $user->id)->where('day', $day)->lockForUpdate()->firstOrFail();
            $gap = $row->last_seen_at === null ? 0 : (int) $row->last_seen_at->diffInSeconds(now(), true);
            $counts = $row->is_active && $input['active'] && $gap <= self::MAX_GAP;
            $row->forceFill([
                'active_seconds' => $row->active_seconds + ($counts ? $gap : 0),
                'idle_count' => $row->idle_count + (! $input['active'] && $row->is_active ? 1 : 0),
                'is_active' => (bool) $input['active'],
                'last_seen_at' => now(),
            ])->save();
        });

        return response()->noContent();
    }

    public function own(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $today = CarbonImmutable::now(self::ZONE);
        $sum = fn (CarbonImmutable $from): int => (int) StaffActiveDay::query()->where('user_id', $request->user()->id)->where('day', '>=', $from->toDateString())->sum('active_seconds');

        return response()->json(['data' => ['today' => $sum($today), 'week' => $sum($today->startOfWeek()), 'month' => $sum($today->startOfMonth())]]);
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $input = $request->validate(['from' => ['sometimes', 'date_format:Y-m-d'], 'to' => ['sometimes', 'date_format:Y-m-d']]);
        $to = isset($input['to']) ? CarbonImmutable::parse($input['to']) : CarbonImmutable::parse(CarbonImmutable::now(self::ZONE)->toDateString());
        $from = isset($input['from']) ? CarbonImmutable::parse($input['from']) : $to->subDays(13);
        if ($from->gt($to) || $from->diffInDays($to) > 92) {
            throw ValidationException::withMessages(['from' => 'Choose a period of up to 3 months.']);
        }
        $rows = StaffActiveDay::query()->whereBetween('day', [$from->toDateString(), $to->toDateString()])
            ->groupBy('user_id')->selectRaw('user_id, sum(active_seconds) as seconds, sum(idle_count) as idles, count(*) as days, max(last_seen_at) as seen')->get()->keyBy('user_id');
        $people = User::query()->whereIn('role', ['admin', 'staff'])
            ->where(fn ($query) => $query->whereNull('disabled_at')->orWhereIn('id', $rows->keys()))->orderBy('name')->get(['id', 'name', 'disabled_at']);

        return response()->json([
            'data' => $people->map(fn (User $person): array => [
                'id' => $person->id, 'name' => $person->name, 'disabled' => $person->disabled_at !== null,
                'active_seconds' => (int) ($rows[$person->id]->seconds ?? 0), 'idle_count' => (int) ($rows[$person->id]->idles ?? 0), 'days' => (int) ($rows[$person->id]->days ?? 0),
                'last_seen_at' => isset($rows[$person->id]->seen) ? CarbonImmutable::parse($rows[$person->id]->seen, 'UTC')->toISOString() : null,
            ])->sortByDesc('active_seconds')->values(),
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
        ]);
    }
}
