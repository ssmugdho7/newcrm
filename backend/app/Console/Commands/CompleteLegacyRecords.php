<?php

namespace App\Console\Commands;

use App\Models\CustomerAccount;
use App\Models\User;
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
 * Brings over what the import left behind on customers, because this CRM had no place for it then. It only fills in
 * what is empty here, so it is safe on the live CRM and a repeat changes nothing.
 */
#[Signature('crm:complete-legacy-records
    {--connection=legacy : Database connection holding a restored COPY of the legacy database}
    {--prefix=tbl : Legacy table prefix}
    {--dry-run : Show what would change and save nothing}')]
#[Description('Fill in details of customers and contacts imported from the legacy CRM, where they are empty')]
class CompleteLegacyRecords extends Command
{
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
        $this->legacy = DB::connection($name);
        DB::beginTransaction();
        try {
            $this->customers();
            $this->signIns();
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

    /** @return Collection<int, object> */
    private function rows(string $table, string $key): Collection
    {
        return $this->legacy->table($this->option('prefix').$table)->orderBy($key)->get();
    }

    /** The records here, by their number in the legacy CRM. @return Collection<int, int> */
    private function targets(string $source): Collection
    {
        return DB::table('legacy_records')->where('source', $source)->pluck('target_id', 'source_id');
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
