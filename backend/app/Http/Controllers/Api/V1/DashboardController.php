<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\LeadResource;
use App\Models\Appointment;
use App\Models\CalendarEvent;
use App\Models\Lead;
use App\Models\LeadStatus;
use App\Models\SalesDocument;
use App\Models\Task;
use App\Models\Todo;
use App\Models\User;
use App\Support\DashboardLayout;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** The staff overview. Each person picks which widgets show and in what order; hidden ones aren't worked out. */
class DashboardController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $user = $request->user();
        $layout = DashboardLayout::for($user);
        $shown = array_diff($layout['order'], $layout['hidden']);
        $wants = fn (string ...$keys): bool => array_intersect($keys, $shown) !== [];

        $query = Lead::query()->visibleTo($user);
        $won = LeadStatus::keysFor('won');
        $totals = (clone $query)->selectRaw(
            'COUNT(*) as leads,
             SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as new_leads,
             SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as qualified_leads,
             SUM(CASE WHEN status IN ('.implode(', ', array_fill(0, count($won), '?')).') THEN 1 ELSE 0 END) as won_leads',
            ['new', 'qualified', ...$won]
        )->first();

        $recent = $wants('recent_leads') ? $query->with('assignees:id,name')->latest('id')->limit(5)->get() : collect();

        return response()->json(['data' => [
            'metrics' => [
                'leads' => (int) $totals->leads,
                'new_leads' => (int) $totals->new_leads,
                'qualified_leads' => (int) $totals->qualified_leads,
                'won_leads' => (int) $totals->won_leads,
            ],
            'recent_leads' => LeadResource::collection($recent),
            'layout' => $layout + ['labels' => array_intersect_key(DashboardLayout::WIDGETS, array_flip($layout['order']))],
            'my_todos' => $wants('my_todos') ? $this->todos($user) : null,
            'my_tasks' => $wants('my_tasks') ? $this->tasks($user) : null,
            'coming_up' => $wants('coming_up') ? $this->comingUp($user) : null,
            'unpaid_invoices' => $wants('unpaid_invoices') ? $this->unpaid() : null,
            'world_clocks' => $wants('world_clocks') ? ['zones' => DashboardLayout::clocks($user)] : null,
        ]]);
    }

    /** Saves the person's widget order and which ones are hidden. Sending no order resets to the default. */
    public function saveLayout(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $available = DashboardLayout::available($user);
        $input = $request->validate([
            'order' => ['present', 'array', 'max:'.count($available)],
            'order.*' => ['string', 'distinct', Rule::in($available)],
            'hidden' => ['present', 'array', 'max:'.count($available)],
            'hidden.*' => ['string', 'distinct', Rule::in($available)],
        ]);
        $user->dashboard_layout = $input['order'] === [] && $input['hidden'] === [] ? null : ['order' => array_values($input['order']), 'hidden' => array_values($input['hidden'])];
        $user->save();

        return response()->json(['data' => DashboardLayout::for($user)]);
    }

    /** Saves the cities on the person's World clocks widget, in order. An empty list goes back to the default. */
    public function saveClocks(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate([
            'zones' => ['present', 'array', 'max:'.DashboardLayout::MAX_CLOCKS],
            'zones.*' => ['string', 'distinct', Rule::in(timezone_identifiers_list())],
        ]);
        $user->world_clocks = $input['zones'] === [] ? null : array_values($input['zones']);
        $user->save();

        return response()->json(['data' => ['zones' => DashboardLayout::clocks($user)]]);
    }

    private function todos(User $user): array
    {
        $open = Todo::query()->where('user_id', $user->id)->where('status', '!=', 'done');

        return ['open' => (clone $open)->count(),
            'items' => $open->orderByRaw("CASE WHEN status = 'doing' THEN 0 ELSE 1 END")->orderBy('position')->orderByDesc('id')->limit(5)->get()
                ->map(fn (Todo $todo): array => ['id' => $todo->id, 'body' => $todo->body, 'status' => $todo->status])->all()];
    }

    private function tasks(User $user): array
    {
        $open = Task::query()->visibleToStaff($user)->where('status', '!=', 'completed')->whereHas('assignees', fn ($staff) => $staff->whereKey($user->id));
        $today = CarbonImmutable::now('America/New_York')->toDateString();

        return ['open' => (clone $open)->count(),
            'overdue' => (clone $open)->whereNotNull('due_on')->where('due_on', '<', $today)->count(),
            'items' => $open->with('project:id,name')->orderByRaw('CASE WHEN due_on IS NULL THEN 1 ELSE 0 END')->orderBy('due_on')->orderBy('id')->limit(5)->get()
                ->map(fn (Task $task): array => ['id' => $task->id, 'name' => $task->name, 'status' => $task->status, 'due_on' => $task->due_on?->toDateString(),
                    'project' => $task->project ? ['id' => $task->project->id, 'name' => $task->project->name] : null])->all()];
    }

    /** The person's appointments and their own or shared calendar events over the next seven days. */
    private function comingUp(User $user): array
    {
        $from = CarbonImmutable::now();
        $to = CarbonImmutable::now('America/New_York')->startOfDay()->addDays(8)->utc();
        $visits = Appointment::query()->visibleTo($user)->whereIn('status', ['requested', 'scheduled'])
            ->whereHas('attendees', fn ($staff) => $staff->whereKey($user->id))
            ->where('ends_at', '>', $from)->where('starts_at', '<', $to)->orderBy('starts_at')->limit(8)->get()
            ->map(fn (Appointment $visit): array => ['kind' => 'appointment', 'id' => $visit->id, 'title' => $visit->title,
                'starts_at' => $visit->starts_at->toISOString(), 'ends_at' => $visit->ends_at?->toISOString()]);
        $events = CalendarEvent::query()->visibleTo($user)->where('starts_at', '<', $to)
            ->where(fn ($q) => $q->where('ends_at', '>', $from)->orWhere(fn ($open) => $open->whereNull('ends_at')->where('starts_at', '>=', $from->subDay())))
            ->orderBy('starts_at')->limit(8)->get()
            ->map(fn (CalendarEvent $event): array => ['kind' => 'event', 'id' => $event->id, 'title' => $event->title,
                'starts_at' => $event->starts_at->toISOString(), 'ends_at' => $event->ends_at?->toISOString()]);

        return ['items' => $visits->concat($events)->sortBy('starts_at')->take(8)->values()->all()];
    }

    private function unpaid(): array
    {
        $today = CarbonImmutable::now('America/New_York')->startOfDay();
        $invoices = SalesDocument::query()->receivable()->limit(2000)->get();
        $overdue = $invoices->filter(fn (SalesDocument $invoice): bool => $invoice->paymentStatus($today) === 'overdue');

        return ['count' => $invoices->count(), 'balance_cents' => (int) $invoices->sum(fn (SalesDocument $invoice): int => $invoice->balanceCents()),
            'overdue_count' => $overdue->count(), 'overdue_cents' => (int) $overdue->sum(fn (SalesDocument $invoice): int => $invoice->balanceCents())];
    }
}
