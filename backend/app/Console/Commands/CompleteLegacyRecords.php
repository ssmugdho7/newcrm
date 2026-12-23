<?php

namespace App\Console\Commands;

use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\ProjectMilestone;
use App\Models\ProjectStatus;
use App\Models\Task;
use App\Models\User;
use App\Support\Legacy\CompletesExpensesAndTickets;
use App\Support\Legacy\CompletesLeadsAndTasks;
use Carbon\CarbonImmutable;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Database\Connection;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Brings over what the import left behind on customers, projects, leads, tasks, expenses and support tickets, because this CRM had no place for it then. It only fills in
 * what is empty here, so it is safe on the live CRM and a repeat changes nothing.
 */
#[Signature('crm:complete-legacy-records
    {--connection=legacy : Database connection holding a restored COPY of the legacy database}
    {--prefix=tbl : Legacy table prefix}
    {--uploads= : Path to a copy of the legacy "uploads" folder, for files of leads and to-dos}
    {--dry-run : Show what would change and save nothing}')]
#[Description('Fill in details of customers, contacts, projects, leads, tasks, expenses and tickets imported from the legacy CRM, where they are empty')]
class CompleteLegacyRecords extends Command
{
    use CompletesExpensesAndTickets;
    use CompletesLeadsAndTasks;

    private const TIMEZONE = 'America/New_York';

    /** @var array<string, int> */
    private array $done = [];

    private Connection $legacy;

    public function handle(): int
    {
        $name = (string) $this->option('connection');
        if ($name === config('database.default')) {
            $this->error('The legacy connection must be a separate copy, not this application\'s own database.');

            return self::FAILURE;
        }
        if ($this->option('uploads') !== null && ! is_dir((string) $this->option('uploads'))) {
            $this->error('That uploads folder does not exist.');

            return self::FAILURE;
        }
        $this->legacy = DB::connection($name);
        DB::beginTransaction();
        try {
            $this->customers();
            $this->signIns();
            $this->projects();
            $this->tasks();
            $this->milestones();
            $this->leads();
            $this->leadFields();
            $this->taskLinks();
            $this->checklists();
            $this->workFiles();
            $this->expenses();
            $this->tickets();
            $this->option('dry-run') ? DB::rollBack() : DB::commit();
        } catch (Throwable $error) {
            DB::rollBack();
            $this->error('Stopped and nothing was saved: '.$error->getMessage());

            return self::FAILURE;
        }
        $this->table(['What', 'Count'], collect($this->done)->map(fn (int $count, string $what): array => [$what, $count])->values()->all());
        $this->info($this->option('dry-run') ? 'Dry run: nothing was saved.' : 'Saved.');

        return self::SUCCESS;
    }

    private function customers(): void
    {
        $this->done += ['Homes and businesses told apart' => 0, 'Customers made inactive' => 0, 'Websites' => 0, 'Service addresses' => 0, 'Primary contacts' => 0];
        [$accounts, $people] = [$this->targets('clients'), $this->targets('contacts')];
        foreach ($this->rows('clients', 'userid') as $row) {
            $account = CustomerAccount::query()->find($accounts[$row->userid] ?? 0);
            // Once somebody said home or business, here or in an earlier run, the customer is theirs to change.
            if ($account === null || $account->kind !== null) {
                continue;
            }
            $account->timestamps = false;
            $account->kind = filled($row->company ?? null) ? 'business' : 'home';
            $this->done['Homes and businesses told apart']++;
            if ((int) ($row->active ?? 1) === 0 && $account->disabled_at === null) {
                $account->disabled_at = now();
                $this->done['Customers made inactive']++;
            }
            $website = trim((string) ($row->website ?? ''));
            $website = $website === '' || preg_match('~^https?://~i', $website) === 1 ? $website : 'https://'.$website;
            if ($account->website === null && $website !== '' && strlen($website) <= 255 && filter_var($website, FILTER_VALIDATE_URL)) {
                $account->website = $website;
                $this->done['Websites']++;
            }
            // The import kept the billing address. The customer's own one is where the work is, when it differs.
            $own = $this->address($row);
            if ($account->service_address === null && $own !== null && $this->plain($own) !== $this->plain((string) $account->billing_address)) {
                $account->service_address = $own;
                $this->done['Service addresses']++;
            }
            $primary = $this->legacy->table($this->option('prefix').'contacts')->where('userid', $row->userid)->where('is_primary', 1)->value('id');
            if ($account->primary_contact_id === null && $account->contacts()->whereKey($people[$primary] ?? 0)->exists()) {
                $account->primary_contact_id = $people[$primary];
                $this->done['Primary contacts']++;
            }
            $account->saveQuietly();
        }
    }

    /** When each contact and staff member last signed in. */
    private function signIns(): void
    {
        $this->done += ['Last sign-ins' => 0];
        foreach (['contacts' => 'id', 'staff' => 'staffid'] as $table => $key) {
            $people = $this->targets($table);
            foreach ($this->rows($table, $key) as $row) {
                $at = (string) ($row->last_login ?? '');
                if (isset($people[$row->{$key}]) && preg_match('/^20[0-3]\d-\d\d-\d\d \d\d:\d\d:\d\d$/', $at) === 1) {
                    $this->done['Last sign-ins'] += User::query()->whereKey($people[$row->{$key}])->whereNull('last_login_at')->toBase()->update(['last_login_at' => CarbonImmutable::parse($at, self::TIMEZONE)->utc()]);
                }
            }
        }
    }

    /** The company's own status, the deadline, the price and how the work is billed. */
    private function projects(): void
    {
        $this->done += ['Project statuses' => 0, 'Project deadlines' => 0, 'Project prices and rates' => 0, 'Estimated hours' => 0, 'Progress set by hand' => 0];
        $projects = $this->targets('projects');
        $names = [1 => 'Lead / Contacted', 2 => 'Site Visit Scheduled', 3 => 'Site Visit Completed', 4 => 'Drawings Pending', 5 => 'Design Discussion'];
        $custom = $this->option('prefix').'si_custom_status';
        if ($this->legacy->getSchemaBuilder()->hasTable($custom)) {
            // The first five were renamed by the company; the module lists clashing names under the same numbers.
            $names += $this->legacy->table($custom)->where('relto', 'projects')->pluck('name', 'id')->all();
        }
        $statuses = ProjectStatus::query()->get()->keyBy(fn (ProjectStatus $status): string => $this->plain($status->name));
        foreach ($this->rows('projects', 'id') as $row) {
            $project = Project::query()->find($projects[$row->id] ?? 0);
            // Once it has a status, here or in an earlier run, the project is theirs to change.
            if ($project === null || $project->project_status_id !== null) {
                continue;
            }
            $project->timestamps = false;
            $status = $statuses[$this->plain($names[(int) ($row->status ?? 0)] ?? '')] ?? null;
            // One that was moved here since the import keeps what the team made of it.
            if ($status !== null && $project->status === $this->importedPhase((int) $row->status, $status->name)) {
                $project->status = $status->phase;
                $project->project_status_id = $status->id;
                $this->done['Project statuses']++;
            }
            $day = fn (mixed $value): ?string => preg_match('/^20\d\d-\d\d-\d\d/', (string) $value, $found) === 1 ? $found[0] : null;
            if ($project->deadline_on === null && $day($row->deadline ?? null) !== null) {
                $project->deadline_on = $day($row->deadline);
                $this->done['Project deadlines']++;
            }
            if ($project->finished_on === null && $project->status === 'completed') {
                $project->finished_on = $day($row->date_finished ?? null);
            }
            if ($project->cost_cents === null && $project->rate_cents === null) {
                $project->billing_type = [2 => 'project_hours', 3 => 'task_hours'][(int) ($row->billing_type ?? 1)] ?? 'fixed';
                [$cost, $rate] = [(int) round((float) ($row->project_cost ?? 0) * 100), (int) round((float) ($row->project_rate_per_hour ?? 0) * 100)];
                $project->cost_cents = $cost > 0 ? $cost : null;
                $project->rate_cents = $rate > 0 ? $rate : null;
                $this->done['Project prices and rates'] += $cost > 0 || $rate > 0 ? 1 : 0;
            }
            if ($project->estimated_hours === null && (float) ($row->estimated_hours ?? 0) > 0) {
                $project->estimated_hours = min(100000, (float) $row->estimated_hours);
                $this->done['Estimated hours']++;
            }
            if ($project->progress === null && (int) ($row->progress_from_tasks ?? 1) === 0) {
                $project->progress = max(0, min(100, (int) ($row->progress ?? 0)));
                $this->done['Progress set by hand']++;
            }
            $project->saveQuietly();
        }
    }

    /** What LegacyImporter::projects() made of a status. It took 4 and 5 for "finished", which they are not here. */
    private function importedPhase(int $status, string $name): string
    {
        return [1 => 'planning', 2 => 'in_progress', 3 => 'in_progress', 4 => 'completed', 5 => 'completed'][$status] ?? match (true) {
            preg_match('/complete|finished|cancel/i', $name) === 1 => 'completed',
            preg_match('/not started|drawing|estimate|contract|permit/i', $name) === 1 => 'planning',
            default => 'in_progress',
        };
    }

    /** Start date, priority, milestone and what is billed by the hour. */
    private function tasks(): void
    {
        $this->done += ['Tasks completed with their details' => 0];
        [$tasks, $milestones] = [$this->targets('tasks'), $this->targets('milestones')];
        foreach ($this->rows('tasks', 'id') as $row) {
            $task = Task::query()->find($tasks[$row->id] ?? 0);
            if ($task === null || $task->starts_on !== null) {
                continue;
            }
            $start = preg_match('/^20\d\d-\d\d-\d\d/', (string) ($row->startdate ?? ''), $found) === 1 ? $found[0] : null;
            $task->timestamps = false;
            $task->starts_on = $start !== null && ($task->due_on === null || $start <= $task->due_on->toDateString()) ? $start : null;
            if ($task->priority === 'medium') {
                $task->priority = [1 => 'low', 2 => 'medium', 3 => 'high', 4 => 'urgent'][(int) ($row->priority ?? 2)] ?? 'medium';
            }
            if ((int) ($row->is_public ?? 0) === 1) {
                $task->is_public = true;
            }
            // The import had one status for "Testing" and "Awaiting Feedback".
            if ((int) ($row->status ?? 0) === 3 && $task->status === 'review') {
                $task->status = 'testing';
            }
            $milestone = $milestones[(int) ($row->milestone ?? 0)] ?? null;
            if ($task->project_milestone_id === null && $milestone !== null && ProjectMilestone::query()->whereKey($milestone)->where('project_id', $task->project_id)->exists()) {
                $task->project_milestone_id = $milestone;
            }
            $rate = (int) round((float) ($row->hourly_rate ?? 0) * 100);
            if ($task->hourly_rate_cents === null && $rate > 0) {
                $task->hourly_rate_cents = $rate;
                $task->billable = (int) ($row->billable ?? 0) === 1;
            }
            if ($task->isDirty()) {
                $task->saveQuietly();
                $this->done['Tasks completed with their details']++;
            }
        }
    }

    private function milestones(): void
    {
        $this->done += ['Milestone details' => 0];
        $targets = $this->targets('milestones');
        foreach ($this->rows('milestones', 'id') as $row) {
            $step = ProjectMilestone::query()->find($targets[$row->id] ?? 0);
            $text = trim(html_entity_decode(strip_tags((string) ($row->description ?? '')), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            if ($step !== null && $step->description === null && $text !== '') {
                $step->timestamps = false;
                $step->description = Str::limit($text, 3000, '');
                $step->saveQuietly();
                $this->done['Milestone details']++;
            }
        }
    }

    /** @return Collection<int, object> */
    private function rows(string $table, string $key): Collection
    {
        return $this->legacy->table($this->option('prefix').$table)->orderBy($key)->get();
    }

    /** The records here, by their number in the legacy CRM. @return Collection<int, int> */
    private function targets(string $source, ?string $table = null): Collection
    {
        return DB::table('legacy_records')->where('source', $source)->when($table, fn ($records) => $records->where('target', $table))->pluck('target_id', 'source_id');
    }

    private function address(object $row): ?string
    {
        $part = fn (string $name): string => trim((string) ($row->{$name} ?? ''));
        $town = trim(implode(', ', array_filter([$part('city'), trim($part('state').' '.$part('zip'))])));

        return Str::limit(implode("\n", array_filter([$part('address'), $town])), 1000, '') ?: null;
    }

    private function plain(string $value): string
    {
        return (string) preg_replace('/[^a-z0-9]/', '', strtolower($value));
    }
}
