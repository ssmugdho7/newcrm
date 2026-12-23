<?php

namespace App\Console\Commands;

use App\Models\Agreement;
use App\Models\ContractType;
use App\Models\CustomField;
use App\Models\Project;
use App\Support\SafeHtml;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Throwable;

/**
 * Brings over what the import left behind on contracts: types, project, private description, "marked as signed" and
 * the contract fields nobody had filled in. Unlike the import it only fills in what is empty here, so it never
 * replaces the team's changes and a repeat changes nothing.
 */
#[Signature('crm:complete-legacy-contracts
    {--connection=legacy : Database connection holding a restored COPY of the legacy database}
    {--prefix=tbl : Legacy table prefix}
    {--dry-run : Show what would change and save nothing}')]
#[Description('Fill in the type, project and description of contracts imported from the legacy CRM, where they are empty')]
class CompleteLegacyContracts extends Command
{
    private const FIELD_TYPES = ['textarea' => 'textarea', 'number' => 'number', 'date_picker' => 'date', 'link' => 'link'];

    /** @var array<string, int> */
    private array $done = ['Contract types added' => 0, 'Contract fields added' => 0, 'Types filled in' => 0, 'Projects linked' => 0, 'Descriptions filled in' => 0, 'Marked as signed' => 0];

    public function handle(): int
    {
        $name = (string) $this->option('connection');
        if ($name === config('database.default')) {
            $this->error('The legacy connection must be a separate copy, not this application\'s own database.');

            return self::FAILURE;
        }
        $legacy = DB::connection($name);
        $dryRun = (bool) $this->option('dry-run');

        DB::beginTransaction();
        try {
            $this->fields($legacy);
            $this->agreements($legacy, 'contracts', $this->types($legacy));
            $this->agreements($legacy, 'proposals', []);
            $dryRun ? DB::rollBack() : DB::commit();
        } catch (Throwable $error) {
            DB::rollBack();
            $this->error('Stopped and nothing was saved: '.$error->getMessage());

            return self::FAILURE;
        }
        $this->table(['What', 'Count'], collect($this->done)->map(fn (int $count, string $what): array => [$what, $count])->values()->all());
        $this->info($dryRun ? 'Dry run: nothing was saved.' : 'Saved.');

        return self::SUCCESS;
    }

    private function legacyTable(string $name): string
    {
        return $this->option('prefix').$name;
    }

    private function has(Connection $legacy, string $table): bool
    {
        return Schema::connection($legacy->getName())->hasTable($this->legacyTable($table));
    }

    /** @return array<int, int> legacy type id => type here */
    private function types(Connection $legacy): array
    {
        $types = [];
        foreach ($this->has($legacy, 'contracts_types') ? $legacy->table($this->legacyTable('contracts_types'))->orderBy('id')->get() : [] as $row) {
            $label = Str::limit(Str::squish(html_entity_decode((string) $row->name, ENT_QUOTES | ENT_HTML5)), 100, '');
            if ($label === '') {
                continue;
            }
            $type = ContractType::firstOrCreate(['name' => $label]);
            $this->done['Contract types added'] += $type->wasRecentlyCreated ? 1 : 0;
            $types[(int) $row->id] = $type->id;
        }

        return $types;
    }

    /** The import skipped contract fields without values, yet staff still expect to fill them in. */
    private function fields(Connection $legacy): void
    {
        if (! $this->has($legacy, 'customfields')) {
            return;
        }
        foreach ($legacy->table($this->legacyTable('customfields'))->where('fieldto', 'contracts')->where('active', 1)->orderBy('id')->get() as $row) {
            $label = Str::limit(Str::squish((string) $row->name), 150, '');
            $known = DB::table('legacy_records')->where('source', 'customfields')->where('source_id', $row->id)->exists()
                || CustomField::where('record_type', 'contract')->where('name', $label)->exists();
            // Lists of choices need their options checked by a person, so they are left for Custom fields.
            if ($label === '' || $known || in_array($row->type, ['select', 'multiselect', 'checkbox'], true)) {
                continue;
            }
            CustomField::create(['record_type' => 'contract', 'name' => $label, 'type' => self::FIELD_TYPES[$row->type] ?? 'text',
                'position' => (int) CustomField::where('record_type', 'contract')->max('position') + 1, 'customer_visible' => false, 'sensitive' => false, 'hidden' => false]);
            $this->done['Contract fields added']++;
        }
    }

    /** @param  array<int, int>  $types */
    private function agreements(Connection $legacy, string $source, array $types): void
    {
        if (! $this->has($legacy, $source)) {
            return;
        }
        $records = DB::table('legacy_records')->where('source', $source)->pluck('target_id', 'source_id');
        $projects = DB::table('legacy_records')->where('source', 'projects')->pluck('target_id', 'source_id');
        foreach ($legacy->table($this->legacyTable($source))->orderBy('id')->get() as $row) {
            $agreement = isset($records[$row->id]) ? Agreement::find($records[$row->id]) : null;
            if ($agreement === null) {
                continue;
            }
            $agreement->timestamps = false;
            $type = $types[(int) ($row->contract_type ?? 0)] ?? null;
            if ($agreement->contract_type_id === null && $type !== null) {
                $agreement->contract_type_id = $type;
                $this->done['Types filled in']++;
            }
            $project = Project::find($projects[(int) ($row->project_id ?? 0)] ?? 0);
            if ($agreement->project_id === null && $project !== null) {
                if ($project->customer_account_id === $agreement->customer_account_id) {
                    $agreement->project_id = $project->id;
                    $this->done['Projects linked']++;
                } else {
                    $this->warn("{$agreement->kind} {$agreement->id}: its old project belongs to another customer now, so it was not linked.");
                }
            }
            $description = $source === 'contracts' ? $this->description($row) : '';
            if (trim((string) $agreement->description) === '' && $description !== '') {
                $agreement->description = $description;
                $this->done['Descriptions filled in']++;
            }
            $onPaper = (int) ($row->marked_as_signed ?? 0) === 1 && (int) ($row->signed ?? 0) !== 1;
            if ($onPaper && $agreement->status === 'accepted' && $agreement->signature === null && $agreement->marked_signed_at === null) {
                $agreement->marked_signed_at = $agreement->accepted_at;
                $this->done['Marked as signed']++;
            }
            $agreement->isDirty() && $agreement->saveQuietly();
        }
    }

    /** The private description, with the map link staff kept beside it. */
    private function description(object $row): string
    {
        $lines = [trim(SafeHtml::lines(nl2br((string) ($row->description ?? ''))))];
        foreach (get_object_vars($row) as $column => $value) {
            if (str_contains($column, 'map') && is_string($value) && preg_match('#^https?://\S+$#', trim($value)) === 1) {
                $lines[] = 'Map: '.trim($value);
            }
        }

        return Str::limit(implode("\n", array_filter($lines)), 20000, '');
    }
}
