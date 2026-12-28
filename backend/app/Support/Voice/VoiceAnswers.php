<?php

namespace App\Support\Voice;

use App\Models\Agreement;
use App\Models\Appointment;
use App\Models\CalendarEvent;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\Lead;
use App\Models\LeadStatus;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\ProjectList;
use App\Support\ProposalList;
use App\Support\SalesList;
use App\Support\TaskList;
use App\Support\TicketList;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * The numbers behind a spoken answer: "how much came in this month?", "who owes me money?", "how is my day?".
 * The browser makes the sentence (answers.ts). The numbers follow the same rules as the pages, so "see all" shows
 * the same records, and a person only hears about what those pages would show them.
 */
final class VoiceAnswers
{
    /** What can be asked about, and the grant it needs. Null: every staff member, each their own part. */
    public const TOPICS = [
        'leads' => null, 'customers' => Permissions::CUSTOMERS_MANAGE,
        'received' => Permissions::SALES_VIEW, 'invoiced' => Permissions::SALES_VIEW, 'owed' => Permissions::SALES_VIEW, 'overdue' => Permissions::SALES_VIEW,
        'spent' => Permissions::SALES_VIEW, 'profit' => Permissions::SALES_VIEW, 'estimates' => Permissions::SALES_VIEW, 'best' => Permissions::SALES_VIEW,
        'appointments' => null, 'tasks' => null, 'projects' => null, 'tickets' => null, 'contact' => null,
        'day' => null, 'business' => Permissions::SALES_VIEW,
    ];

    /** "last_7_days", "month_10" (the latest October) and "weekday_5" (the next Friday) are counted too. */
    public const PERIOD = '/^(today|yesterday|tomorrow|(this|last|next)_(week|month|year)|last_\d{1,3}_days|month_(1[0-2]|[1-9])|weekday_[1-7])$/';

    /** A name in these is the name of a customer. For expenses it is what the money went to. */
    private const OF_CUSTOMER = ['received', 'invoiced', 'owed', 'overdue', 'estimates', 'appointments', 'projects'];

    private const ROWS = 6;

    /** From here on two names sound the same, out of 100. */
    public const ALIKE = 78;

    /** @param  int|null  $customer  only what belongs to this customer */
    private function __construct(private readonly User $user, private readonly ?string $period, private readonly ?int $customer = null, private readonly ?string $for = null) {}

    public static function allows(User $user, string $about): bool
    {
        $grant = self::TOPICS[$about];

        return $user->isStaff() && ($grant === null || $user->hasPermission($grant));
    }

    /**
     * @param  string|null  $name  a customer, as it was said; for expenses what they were for
     * @param  int|null  $customer  the one they picked, when several have that name
     * @param  array{string, int}|null  $record  the kind and the number of whoever they want to reach
     * @return array<string, mixed>
     */
    public static function about(User $user, string $about, ?string $period = null, ?string $name = null, ?int $customer = null, ?array $record = null): array
    {
        if ($about === 'contact') {
            return ['about' => $about] + VoiceContacts::reach($user, $name, ...($record ?? []));
        }
        $asked = ['about' => $about, 'period' => $period];
        $who = null;
        if (($name !== null || $customer !== null) && in_array($about, self::OF_CUSTOMER, true)) {
            $who = $customer !== null ? self::knownTo($user, $about)->whereKey($customer)->get(['id', 'name', 'phone'])->toBase() : self::customersCalled($user, $about, $name);
            $asked['who'] = $who->map(fn (CustomerAccount $one): array => ['id' => $one->id, 'name' => $one->name,
                // Tells two with the same name apart.
                'detail' => $who->where('name', $one->name)->count() > 1 ? $one->phone : null])->values()->all();
            // Nobody, or several: the person has to say which one.
            if ($who->count() !== 1) {
                return $asked + ['count' => 0, 'rows' => []];
            }
        }
        $answers = new self($user, $period, $who?->first()?->id, $about === 'spent' ? $name : null);
        if ($days = $answers->days()) {
            // For the link to all of them.
            $asked['days'] = [$days[0]->toDateString(), $days[1]->toDateString()];
        }

        return $asked + match ($about) {
            'leads' => $answers->leads(),
            'customers' => $answers->customers(),
            'received' => $answers->received(),
            'invoiced' => $answers->invoiced(),
            'owed' => $answers->owed(false),
            'overdue' => $answers->owed(true),
            'spent' => $answers->spent(),
            'profit' => $answers->profit(),
            'estimates' => $answers->estimates(),
            'best' => $answers->best(),
            'appointments' => $answers->appointments(),
            'tasks' => $answers->tasks(),
            'projects' => $answers->projects(),
            'tickets' => $answers->tickets(),
            // Several short answers in one, each as far as this person may know it.
            'day' => self::several($user, ['appointments' => 'today', 'tasks' => null, 'overdue' => null, 'leads' => 'today']),
            'business' => self::several($user, ['received' => $period, 'invoiced' => $period, 'spent' => $period, 'leads' => $period, 'overdue' => null]),
        };
    }

    /**
     * The customers a spoken name can mean. Names are often heard with other letters ("Morgen"), so when none is written
     * like that the ones that sound alike count. Only customers this person may know of.
     *
     * @return Collection<int, CustomerAccount>
     */
    private static function customersCalled(User $user, string $about, string $name): Collection
    {
        $known = self::knownTo($user, $about);
        $written = $known->clone()->whereLike('name', '%'.addcslashes($name, '%_\\').'%')
            ->orderByRaw('CASE WHEN LOWER(name) = ? THEN 0 ELSE 1 END', [Str::lower($name)])->orderBy('name')->orderBy('id')->limit(5)->get(['id', 'name', 'phone']);
        // The whole name counts for one, also when another begins the same.
        $exact = $written->filter(fn (CustomerAccount $one): bool => Str::lower($one->name) === Str::lower($name));
        if ($written->isNotEmpty()) {
            return ($exact->isNotEmpty() ? $exact : $written)->values()->toBase();
        }
        $alike = $known->toBase()->limit(5000)->pluck('name', 'id')->map(fn (string $called): float => self::sounds($name, $called))->filter(fn (float $score): bool => $score >= self::ALIKE)->sortDesc();
        $close = $alike->filter(fn (float $score): bool => $score >= $alike->first() - 4)->keys()->take(5);

        return $close->isEmpty() ? new Collection : CustomerAccount::query()->whereKey($close->all())->orderBy('name')->orderBy('id')->get(['id', 'name', 'phone'])->toBase();
    }

    /** How much a name sounds like the one that was said, from 0 to 100: every word that was said has to be in it, or all of them together sound the same. */
    public static function sounds(string $said, string $name): float
    {
        $words = fn (string $text): array => preg_split('/[^a-z0-9]+/', Str::lower(Str::ascii($text)), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $parts = $words($name);
        $best = array_map(fn (string $word): float => max([0, ...array_map(function (string $part) use ($word): float {
            similar_text($word, $part, $percent);

            return max($percent, metaphone($word) !== '' && metaphone($word) === metaphone($part) ? 88 : 0);
        }, $parts)]), $words($said));

        // Where one word ends and the next begins is often heard wrong: "Janet all" for "Janetal".
        [$whole, $called] = [implode('', $words($said)), implode('', $words($name))];
        similar_text($whole, $called, $joined);
        // In sounds alone a long name may be one off: "Sharin Chaudhry" for "Shirin Chowdhury".
        [$heard, $written] = array_map(fn (string $name): string => str_replace(['TH', '0'], 'T', metaphone($name)), [$whole, $called]);
        $longest = max(strlen($heard), strlen($written));
        $sound = min(strlen($heard), strlen($written)) > 4 ? min(88, 95 * (1 - levenshtein($heard, $written) / $longest)) : 0;

        return $best === [] ? 0 : max(min($best), $joined, $sound);
    }

    /** The customers this person may hear of when they ask about that. */
    private static function knownTo(User $user, string $about): Builder
    {
        return CustomerAccount::query()->when(self::TOPICS[$about] === null && ! $user->hasPermission(Permissions::CUSTOMERS_MANAGE), fn (Builder $query) => $query->whereIn('id', match ($about) {
            'projects' => Project::query()->forStaff($user)->whereNotNull('customer_account_id')->select('customer_account_id'),
            default => Appointment::query()->visibleTo($user)->whereNotNull('customer_account_id')->select('customer_account_id'),
        }));
    }

    /** @param array<string, string|null> $topics */
    private static function several(User $user, array $topics): array
    {
        $parts = [];
        foreach ($topics as $about => $period) {
            if (self::allows($user, $about)) {
                $parts[$about] = self::about($user, $about, $period);
            }
        }

        return ['count' => count($parts), 'rows' => [], 'parts' => $parts];
    }

    /* ------------------------------------------------------------------ days */

    /** The first and the last day that are meant. @return array{CarbonImmutable, CarbonImmutable}|null */
    private function days(): ?array
    {
        $today = BusinessDay::today();
        if ($this->period === null) {
            return null;
        }
        if (preg_match('/^last_(\d+)_days$/', $this->period, $some)) {
            return [$today->subDays(max(1, (int) $some[1]) - 1), $today];
        }
        if (preg_match('/^month_(\d+)$/', $this->period, $some)) {
            $first = $today->startOfMonth()->setMonth((int) $some[1]);
            $first = $first->gt($today) ? $first->subYearNoOverflow() : $first;

            return [$first, $first->endOfMonth()->startOfDay()];
        }
        if (preg_match('/^weekday_(\d)$/', $this->period, $some)) {
            $day = $today->addDays(((int) $some[1] - $today->dayOfWeekIso + 7) % 7);

            return [$day, $day];
        }
        if (preg_match('/^(this|last|next)_(week|month|year)$/', $this->period, $some)) {
            $by = ['last' => -1, 'this' => 0, 'next' => 1][$some[1]];
            $first = match ($some[2]) {
                'week' => $today->startOfWeek(CarbonImmutable::MONDAY)->addWeeks($by),
                'month' => $today->startOfMonth()->addMonthsNoOverflow($by),
                'year' => $today->startOfYear()->addYears($by),
            };

            return [$first, match ($some[2]) {
                'week' => $first->addDays(6),
                'month' => $first->endOfMonth()->startOfDay(),
                'year' => $first->endOfYear()->startOfDay(),
            }];
        }
        $day = ['today' => $today, 'yesterday' => $today->subDay(), 'tomorrow' => $today->addDay()][$this->period];

        return [$day, $day];
    }

    /** The days to compare with. A month that is still running is compared with the same part of the month before. */
    private function daysBefore(): ?array
    {
        $days = $this->days();
        if ($days === null || str_starts_with((string) $this->period, 'next_') || in_array($this->period, ['tomorrow'], true) || str_starts_with((string) $this->period, 'weekday_')) {
            return null;
        }
        [$first, $last] = $days;
        $today = BusinessDay::today();
        if (preg_match('/^(this|last)_(month|year)$/', (string) $this->period, $some)) {
            $before = $some[2] === 'month' ? $first->subMonthNoOverflow() : $first->subYear();
            $until = $some[2] === 'month' ? $before->endOfMonth()->startOfDay() : $before->endOfYear()->startOfDay();

            return [$before, $last->gt($today) ? $until->min($before->addDays((int) $first->diffInDays($today))) : $until];
        }
        if (str_starts_with((string) $this->period, 'month_')) {
            return [$first->subMonthNoOverflow(), $first->subDay()];
        }
        $length = (int) $first->diffInDays($last) + 1;

        return [$first->subDays($length), ($last->gt($today) ? $today : $last)->subDays($length)];
    }

    /** For columns with a day in them. */
    private static function on(Builder $query, string $column, ?array $days): Builder
    {
        return $days === null ? $query : $query->where($column, '>=', $days[0]->toDateString())->where($column, '<', $days[1]->addDay()->toDateString());
    }

    /** For columns with a moment in them: a day begins at midnight in New York. */
    private static function during(Builder $query, string $column, ?array $days): Builder
    {
        return $days === null ? $query : $query->where($column, '>=', BusinessDay::startOf($days[0]->toDateString()))->where($column, '<', BusinessDay::startOf($days[1]->addDay()->toDateString()));
    }

    private function ofCustomer(Builder $query): Builder
    {
        return $this->customer === null ? $query : $query->where($query->getModel()->qualifyColumn('customer_account_id'), $this->customer);
    }

    /** @return array<string, mixed> */
    private static function row(string $kind, ?int $id, ?string $title, ?string $detail = null, ?int $cents = null, mixed $at = null): array
    {
        return ['kind' => $kind, 'id' => $id, 'title' => (string) $title, 'detail' => $detail, 'cents' => $cents, 'at' => $at instanceof CarbonImmutable ? $at->toISOString() : $at];
    }

    /** @param Collection<int, mixed> $list */
    private static function rows(Collection $list, callable $make): array
    {
        return $list->take(self::ROWS)->map($make)->values()->all();
    }

    /* ------------------------------------------------------------------ people */

    private function leads(): array
    {
        $all = fn (): Builder => Lead::query()->visibleTo($this->user)->whereNull('junk_at');
        $asked = self::during($all(), 'leads.created_at', $this->days());
        $before = $this->daysBefore();

        return [
            'count' => (clone $asked)->count(),
            'open' => $all()->whereNotIn('leads.status', LeadStatus::keysFor('won', 'lost'))->count(),
            'before' => $before ? ['count' => self::during($all(), 'leads.created_at', $before)->count()] : null,
            'rows' => self::rows($asked->latest('leads.created_at')->latest('leads.id')->limit(self::ROWS)->get(),
                fn (Lead $lead): array => self::row('lead', $lead->id, $lead->name, $lead->city ?: $lead->phone, null, $lead->created_at?->toISOString())),
        ];
    }

    private function customers(): array
    {
        $asked = self::during(CustomerAccount::query(), 'created_at', $this->days());
        $before = $this->daysBefore();

        return [
            'count' => (clone $asked)->count(),
            'before' => $before ? ['count' => self::during(CustomerAccount::query(), 'created_at', $before)->count()] : null,
            'rows' => self::rows($asked->latest('created_at')->latest('id')->limit(self::ROWS)->get(),
                fn (CustomerAccount $customer): array => self::row('customer', $customer->id, $customer->name, $customer->phone, null, $customer->created_at?->toISOString())),
        ];
    }

    /* ------------------------------------------------------------------ money */

    /** Money that came in. A credit note put on an invoice is no money. */
    private function payments(?array $days): Builder
    {
        $query = self::on(SalesPayment::query()->where('method', '!=', SalesPayment::CREDIT), 'paid_on', $days);

        return $this->customer === null ? $query : $query->whereHas('document', fn (Builder $invoice) => $this->ofCustomer($invoice));
    }

    private function received(): array
    {
        $asked = $this->payments($this->days());
        $before = $this->daysBefore();

        return [
            'count' => (clone $asked)->count(),
            'cents' => (int) (clone $asked)->sum('amount_cents'),
            'before' => $before ? ['count' => $this->payments($before)->count(), 'cents' => (int) $this->payments($before)->sum('amount_cents')] : null,
            'rows' => self::rows($asked->with('document.customerAccount:id,name')->latest('paid_on')->latest('id')->limit(self::ROWS)->get(),
                fn (SalesPayment $payment): array => self::row('sale', $payment->sales_document_id, $payment->document?->customerAccount?->name ?? $payment->document?->title, $payment->document?->number(), $payment->amount_cents, $payment->paid_on->toDateString())),
        ];
    }

    private function invoiced(): array
    {
        $invoices = fn (?array $days): Builder => $this->ofCustomer(self::on(SalesDocument::query()->where('kind', 'invoice')->where('status', 'published'), 'issue_date', $days));
        $asked = $invoices($this->days());
        $before = $this->daysBefore();

        return [
            'count' => (clone $asked)->count(),
            'cents' => (int) (clone $asked)->sum('total_cents'),
            'before' => $before ? ['count' => $invoices($before)->count(), 'cents' => (int) $invoices($before)->sum('total_cents')] : null,
            'rows' => self::rows($asked->with('customerAccount:id,name')->latest('issue_date')->latest('id')->limit(self::ROWS)->get(),
                fn (SalesDocument $invoice): array => self::row('sale', $invoice->id, $invoice->customerAccount?->name ?? $invoice->title, $invoice->number(), $invoice->total_cents, $invoice->issue_date?->toDateString())),
        ];
    }

    /** What customers still have to pay. "Who owes me" lists the customers, "what is overdue" the invoices. */
    private function owed(bool $late): array
    {
        $today = BusinessDay::date();
        $open = $this->ofCustomer(SalesDocument::query()->receivable())->with('customerAccount:id,name')
            ->get(['id', 'number', 'kind', 'title', 'customer_account_id', 'due_date', 'total_cents', 'paid_cents']);
        $isLate = fn (SalesDocument $invoice): bool => $invoice->due_date !== null && $invoice->due_date->toDateString() < $today;
        $overdue = $open->filter($isLate);
        $sum = fn (Collection $invoices): int => (int) $invoices->sum(fn (SalesDocument $invoice): int => $invoice->balanceCents());
        $rows = $late
            ? self::rows($overdue->sortByDesc(fn (SalesDocument $invoice): int => $invoice->balanceCents())->values(),
                fn (SalesDocument $invoice): array => self::row('sale', $invoice->id, $invoice->customerAccount?->name ?? $invoice->title, $invoice->number(), $invoice->balanceCents(), $invoice->due_date?->toDateString()))
            : self::rows($open->groupBy('customer_account_id')->sortByDesc($sum)->values(),
                fn (Collection $theirs): array => self::row('customer', $theirs->first()->customer_account_id, $theirs->first()->customerAccount?->name ?? $theirs->first()->title, null, $sum($theirs)) + ['count' => $theirs->count()]);

        return ['count' => $late ? $overdue->count() : $open->count(), 'cents' => $sum($late ? $overdue : $open),
            'late' => $overdue->count(), 'late_cents' => $sum($overdue), 'people' => $open->groupBy('customer_account_id')->count(), 'rows' => $rows];
    }

    private function spent(): array
    {
        $names = ExpenseCategory::names();
        $asked = $this->expenses($this->days(), $names);
        $before = $this->daysBefore();
        $categories = (clone $asked)->toBase()->selectRaw('category, SUM(amount_cents) as cents, COUNT(*) as many')->groupBy('category')->orderByDesc('cents')->limit(self::ROWS)->get();

        return [
            'count' => (clone $asked)->count(),
            'cents' => (int) (clone $asked)->sum('amount_cents'),
            'before' => $before ? ['count' => $this->expenses($before, $names)->count(), 'cents' => (int) $this->expenses($before, $names)->sum('amount_cents')] : null,
            // "On gas": the expenses themselves. Without that, what the money went to.
            'rows' => $this->for !== null ? self::rows($asked->latest('spent_on')->latest('id')->limit(self::ROWS)->get(),
                fn (Expense $expense): array => self::row('expense', $expense->id, $expense->title, $expense->vendor ?: ($names[$expense->category] ?? null), $expense->amount_cents, $expense->spent_on->toDateString())) : self::rows($categories, fn (object $group): array => self::row('category', null, $names[$group->category] ?? $group->category, null, (int) $group->cents) + ['count' => (int) $group->many]),
        ];
    }

    /** @param array<string, string> $names of the categories */
    private function expenses(?array $days, array $names): Builder
    {
        $query = self::on(Expense::query(), 'spent_on', $days);
        if ($this->for === null) {
            return $query;
        }
        // "gasolina|fuel|gas": any of these.
        $words = array_slice(array_filter(array_map(trim(...), explode('|', $this->for))), 0, 6);
        $categories = array_keys(array_filter($names, fn (string $name): bool => Str::contains(Str::lower(Str::ascii($name)), array_map(fn (string $word): string => Str::lower(Str::ascii($word)), $words))));

        return $query->where(function (Builder $some) use ($words, $categories): void {
            $some->whereIn('category', $categories);
            foreach ($words as $word) {
                $like = '%'.addcslashes($word, '%_\\').'%';
                $some->orWhereLike('title', $like)->orWhereLike('vendor', $like);
            }
        });
    }

    private function profit(): array
    {
        $in = $this->received();
        $out = $this->spent();

        return ['count' => $in['count'] + $out['count'], 'cents' => $in['cents'] - $out['cents'], 'in_cents' => $in['cents'], 'out_cents' => $out['cents'],
            'before' => $in['before'] ? ['cents' => $in['before']['cents'] - $out['before']['cents']] : null, 'rows' => []];
    }

    /** Estimates and proposals the customer can still say yes to. */
    private function estimates(): array
    {
        $sent = $this->ofCustomer(SalesDocument::query());
        SalesList::state($sent, 'sent');
        $proposals = $this->ofCustomer(Agreement::query()->where('kind', 'proposal'));
        ProposalList::state($proposals, 'waiting');
        $rows = $sent->clone()->with('customerAccount:id,name')->latest('id')->limit(self::ROWS)->get()->toBase()
            ->map(fn (SalesDocument $one): array => self::row('sale', $one->id, $one->customerAccount?->name ?? $one->title, $one->number(), $one->total_cents, $one->issue_date?->toDateString()))
            ->concat($proposals->clone()->with('customerAccount:id,name')->latest('id')->limit(self::ROWS)->get()->toBase()
                ->map(fn (Agreement $one): array => self::row('proposal', $one->id, $one->customerAccount?->name ?? $one->to_name ?? $one->title, $one->title, $one->value_cents, $one->proposal_date?->toDateString() ?? $one->created_at?->toDateString())));

        return ['count' => $sent->clone()->count() + $proposals->clone()->count(), 'cents' => (int) $sent->clone()->sum('total_cents') + (int) $proposals->clone()->sum('value_cents'),
            'proposals' => $proposals->clone()->count(), 'rows' => self::rows($rows->sortByDesc('at')->values(), fn (array $row): array => $row)];
    }

    /** Who paid the most. */
    private function best(): array
    {
        $paid = $this->payments($this->days())->with('document:id,customer_account_id', 'document.customerAccount:id,name')->get(['id', 'sales_document_id', 'amount_cents'])
            ->filter(fn (SalesPayment $payment): bool => $payment->document?->customerAccount !== null)
            ->groupBy(fn (SalesPayment $payment): int => (int) $payment->document->customer_account_id)
            ->sortByDesc(fn (Collection $theirs): int => (int) $theirs->sum('amount_cents'))->values();

        return ['count' => $paid->count(), 'cents' => (int) $paid->sum(fn (Collection $theirs): int => (int) $theirs->sum('amount_cents')),
            'rows' => self::rows($paid, fn (Collection $theirs): array => self::row('customer', (int) $theirs->first()->document->customer_account_id, $theirs->first()->document->customerAccount->name, null, (int) $theirs->sum('amount_cents')) + ['count' => $theirs->count()])];
    }

    /* ------------------------------------------------------------------ work */

    /** Appointments and calendar events. Without days: what is still to come in the next month. */
    private function appointments(): array
    {
        $days = $this->days();
        $from = $days ? BusinessDay::startOf($days[0]->toDateString()) : CarbonImmutable::now();
        $to = $days ? BusinessDay::startOf($days[1]->addDay()->toDateString()) : $from->addDays(31);
        $visits = $this->ofCustomer(Appointment::query()->visibleTo($this->user)->where('status', '!=', 'cancelled'))
            ->where('starts_at', '>=', $from)->where('starts_at', '<', $to)->with('customer:id,name', 'lead:id,name')->orderBy('starts_at')->limit(300)->get()->toBase()
            ->map(fn (Appointment $visit): array => self::row('appointment', $visit->id, $visit->title, $visit->customer?->name ?? $visit->lead?->name ?? $visit->contact_name ?? $visit->location, null, $visit->starts_at->toISOString()));
        // An event has no customer.
        $events = $this->customer !== null ? collect() : CalendarEvent::query()->visibleTo($this->user)
            ->where('starts_at', '>=', $from)->where('starts_at', '<', $to)->orderBy('starts_at')->limit(300)->get()->toBase()
            ->map(fn (CalendarEvent $event): array => self::row('event', $event->id, $event->title, null, null, $event->starts_at->toISOString()));
        $all = $visits->concat($events)->sortBy('at')->values();

        return ['count' => $all->count(), 'rows' => self::rows($all, fn (array $row): array => $row)];
    }

    /** The person's own open tasks; `team` counts everything they can see. */
    private function tasks(): array
    {
        $all = fn (): Builder => Task::query()->visibleToStaff($this->user)->where('tasks.status', '!=', 'completed');
        $mine = function () use ($all): Builder {
            $query = $all();
            TaskList::state($query, 'mine', $this->user);

            return self::on($query, 'due_on', $this->days());
        };
        $today = BusinessDay::date();

        return [
            'count' => $mine()->count(),
            'team' => self::on($all(), 'due_on', $this->days())->count(),
            'late' => $mine()->where('due_on', '<', $today)->count(),
            'today' => $mine()->whereDate('due_on', $today)->count(),
            'rows' => self::rows($mine()->with('project:id,name')->orderByRaw('CASE WHEN due_on IS NULL THEN 1 ELSE 0 END')->orderBy('due_on')->orderBy('id')->limit(self::ROWS)->get(),
                fn (Task $task): array => self::row('task', $task->id, $task->name, $task->project?->name, null, $task->due_on?->toDateString())),
        ];
    }

    /** Projects at work. With days: the ones that were added then. */
    private function projects(): array
    {
        $days = $this->days();
        $asked = $this->ofCustomer(Project::query()->forStaff($this->user));
        $days === null ? ProjectList::state($asked, 'active', $this->user) : self::during($asked, 'projects.created_at', $days);
        $late = $this->ofCustomer(Project::query()->forStaff($this->user));
        ProjectList::state($late, 'overdue', $this->user);

        return ['count' => $asked->clone()->count(), 'late' => $late->count(),
            'rows' => self::rows($asked->with('customerAccount:id,name')->latest('projects.updated_at')->latest('projects.id')->limit(self::ROWS)->get(),
                fn (Project $project): array => self::row('project', $project->id, $project->name, $project->customerAccount?->name, null, $project->deadline_on?->toDateString()))];
    }

    private function tickets(): array
    {
        $asked = $this->ofCustomer(SupportTicket::query()->visibleTo($this->user));
        $days = $this->days();
        $days === null ? TicketList::state($asked, 'active', $this->user) : self::during($asked, 'support_tickets.created_at', $days);

        return ['count' => $asked->clone()->count(),
            'rows' => self::rows($asked->with('customerAccount:id,name')->latest('support_tickets.id')->limit(self::ROWS)->get(),
                fn (SupportTicket $ticket): array => self::row('ticket', $ticket->id, $ticket->subject, $ticket->customerAccount?->name ?? $ticket->guest_name, null, $ticket->created_at?->toISOString()))];
    }
}
