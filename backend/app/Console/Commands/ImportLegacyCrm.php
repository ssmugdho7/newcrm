<?php

namespace App\Console\Commands;

use App\Support\Legacy\LegacyImporter;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Imports a restored copy of the legacy CRM database (and optionally a copy of its uploads folder).
 * Records are matched by legacy ID, so a repeat makes no duplicates, but it does put the legacy values back over
 * changes made in the new CRM. --dry-run rolls everything back and copies no files.
 */
#[Signature('crm:import-legacy
    {--connection=legacy : Database connection holding the restored legacy copy}
    {--prefix=tbl : Legacy table prefix}
    {--uploads= : Path to a copy of the legacy "uploads" folder, for customer, project and task files}
    {--media= : Path to a copy of the legacy "media" folder (its file manager), for files the old text links to}
    {--old-host= : Host name of the legacy CRM; imported text that links to it is moved onto the new CRM}
    {--only=* : Limit to steps: staff, catalogs, forms, leads, customers, contacts, projects, tickets, sales, agreements, templates, expenses, tasks, purchasing, signoffs, team, files, work, booking, visits, reminders, events, todos, timeline, notes, knowledge, announcements, replies, items, training, chat, timeoff, worklog, customfields, tags, history, accounting, phone, alarms, telegram, solar, links}
    {--dry-run : Run inside a transaction and roll it back}
    {--overwrite-live-changes : Allow a repeat import in production, which replaces what staff changed on imported records}')]
#[Description('Import staff, customers, contacts, leads, projects, tickets, invoices, estimates and files from the legacy CRM copy')]
class ImportLegacyCrm extends Command
{
    public function handle(): int
    {
        $connection = (string) $this->option('connection');
        if ($connection === config('database.default')) {
            $this->error('The legacy connection must be a separate copy, not this application\'s own database.');

            return self::FAILURE;
        }
        $uploads = $this->option('uploads');
        if ($uploads !== null && ! is_dir($uploads)) {
            $this->error("The uploads folder {$uploads} does not exist.");

            return self::FAILURE;
        }

        $media = $this->option('media');
        if ($media !== null && ! is_dir($media)) {
            $this->error("The media folder {$media} does not exist.");

            return self::FAILURE;
        }

        $dryRun = (bool) $this->option('dry-run');
        if (! $dryRun && ! $this->option('overwrite-live-changes') && app()->isProduction() && DB::table('legacy_records')->exists()) {
            $this->error('This CRM is live and already has the legacy records. Importing again would replace what the team has changed since. Nothing was imported.');

            return self::FAILURE;
        }
        $importer = new LegacyImporter(DB::connection($connection), (string) $this->option('prefix'), $uploads, $dryRun, $media, $this->option('old-host'));
        $only = $this->option('only') ?: null;

        DB::beginTransaction();
        try {
            $importer->run($only);
            $dryRun ? DB::rollBack() : DB::commit();
        } catch (Throwable $error) {
            DB::rollBack();
            $this->error('Import stopped and nothing was saved: '.$error->getMessage());

            return self::FAILURE;
        }

        $this->table(['Legacy table', 'Read', 'Created', 'Updated', 'Skipped'],
            collect($importer->report)->map(fn (array $row, string $table) => [$table, ...array_values($row)])->values()->all());
        foreach (array_slice($importer->warnings, 0, 200) as $warning) {
            $this->warn($warning);
        }
        if (count($importer->warnings) > 200) {
            $this->warn((count($importer->warnings) - 200).' more warnings not shown.');
        }
        foreach ($importer->notImported as $line) {
            $this->warn($line);
        }
        $this->info($dryRun ? 'Dry run finished. Nothing was saved.' : 'Import finished.');

        return self::SUCCESS;
    }
}
