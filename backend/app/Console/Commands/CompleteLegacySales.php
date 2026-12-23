<?php

namespace App\Console\Commands;

use App\Models\Project;
use App\Models\SalesDocument;
use App\Support\Legacy\LegacyImporter;
use App\Support\SafeHtml;
use Carbon\CarbonImmutable;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Throwable;

/**
 * Brings over what the import left behind on estimates, invoices and credit notes: project, sale agent, reference,
 * addresses, private note, terms, the customer's answer with its signature, and the whole text, unit and "optional"
 * of each line. It only fills in what is empty here and only rewrites lines nobody has touched, and never changes an
 * amount, so it is safe on the live CRM and a repeat changes nothing.
 */
#[Signature('crm:complete-legacy-sales
    {--connection=legacy : Database connection holding a restored COPY of the legacy database}
    {--prefix=tbl : Legacy table prefix}
    {--uploads= : Path to a copy of the legacy "uploads" folder, for the signatures on estimates}
    {--dry-run : Show what would change and save nothing}')]
#[Description('Fill in the details of estimates, invoices and credit notes imported from the legacy CRM, where they are empty')]
class CompleteLegacySales extends Command
{
    private const SOURCES = ['estimates' => 'estimate', 'invoices' => 'invoice', 'creditnotes' => 'credit_note'];

    private const ACCEPTED = 4;

    private const DECLINED = 3;

    private const LABELS = ['project_id' => 'Projects linked', 'sale_agent_id' => 'Sale agents filled in', 'reference' => 'References filled in',
        'billing_address' => 'Billing addresses filled in', 'shipping_address' => 'Shipping addresses filled in', 'admin_note' => 'Admin notes filled in', 'terms' => 'Terms filled in'];

    /** @var array<string, int> */
    private array $done = [];

    public function handle(): int
    {
        $name = (string) $this->option('connection');
        if ($name === config('database.default')) {
            $this->error('The legacy connection must be a separate copy, not this application\'s own database.');

            return self::FAILURE;
        }
        $uploads = $this->option('uploads');
        if ($uploads !== null && ! is_dir($uploads)) {
            $this->error("The uploads folder {$uploads} does not exist.");

            return self::FAILURE;
        }
        $this->done = array_fill_keys([...array_values(self::LABELS), 'Accepted estimates', 'Declined estimates', 'Signatures added', 'Documents with full line texts'], 0);
        $legacy = DB::connection($name);

        $lines = $this->option('prefix').'itemable';
        if (! Schema::connection($name)->hasColumn($lines, 'is_optional')) {
            $this->warn("{$lines} has no is_optional column, so no line is marked optional.");
        }

        DB::beginTransaction();
        try {
            foreach (self::SOURCES as $source => $kind) {
                $this->documents($legacy, $source, $kind);
            }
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

    private function documents(Connection $legacy, string $source, string $kind): void
    {
        $table = $this->option('prefix').$source;
        if (! Schema::connection($legacy->getName())->hasTable($table)) {
            return;
        }
        $target = fn (string $from) => DB::table('legacy_records')->where('source', $from)->pluck('target_id', 'source_id');
        [$records, $projects, $staff] = [$target($source), $target('projects'), $target('staff')];
        foreach ($legacy->table($table)->orderBy('id')->get() as $row) {
            $document = isset($records[$row->id]) ? SalesDocument::query()->where('kind', $kind)->find($records[$row->id]) : null;
            if ($document === null) {
                continue;
            }
            $document->timestamps = false;
            $project = Project::query()->find($projects[(int) ($row->project_id ?? 0)] ?? 0);
            if ($project !== null && $project->customer_account_id !== $document->customer_account_id) {
                $this->warn("{$document->number()}: its old project belongs to another customer now, so it was not linked.");
                $project = null;
            }
            $ships = (int) ($row->include_shipping ?? 0) === 1;
            $values = [
                'project_id' => $project?->id,
                'sale_agent_id' => $staff[(int) ($row->sale_agent ?? 0)] ?? null,
                'reference' => $this->text($row->reference_no ?? null, 100),
                'billing_address' => $this->address($row, 'billing'),
                'shipping_address' => $ships ? $this->address($row, 'shipping') : null,
                'admin_note' => $this->text($row->adminnote ?? null, 5000),
                'terms' => $this->text($row->terms ?? null, 20000),
            ];
            foreach ($values as $column => $value) {
                if ($value !== null && blank($document->{$column})) {
                    $document->{$column} = $value;
                    $this->done[self::LABELS[$column]]++;
                }
            }
            if ($kind === 'estimate') {
                $this->answer($document, $row);
            }
            if ($kind === 'invoice' && (int) ($row->cancel_overdue_reminders ?? 0) === 1 && ! $document->reminders_paused && $document->status === 'published' && $document->balanceCents() > 0) {
                $this->warn("{$document->number()}: the old CRM sent no overdue reminders for it. Pause them on its page if that still holds.");
            }
            $this->lines($legacy, $document, $kind, (int) $row->id);
            $document->isDirty() && $document->saveQuietly();
        }
    }

    /** What the customer said, unless the estimate has an answer here or went back to draft. */
    private function answer(SalesDocument $document, object $row): void
    {
        $answer = match ((int) ($row->status ?? 0)) {
            self::ACCEPTED => 'accepted', self::DECLINED => 'declined', default => null
        };
        if ($answer !== null && $document->answer === null && $document->status === 'published') {
            $signer = trim(($row->acceptance_firstname ?? '').' '.($row->acceptance_lastname ?? ''));
            $document->forceFill([
                'answer' => $answer, 'answered_at' => $this->date($row->acceptance_date ?? null),
                'signer_name' => $this->text($signer, 120), 'signer_email' => $this->text($row->acceptance_email ?? null, 254), 'signer_ip' => $this->text($row->acceptance_ip ?? null, 45),
            ]);
            $this->done[$answer === 'accepted' ? 'Accepted estimates' : 'Declined estimates']++;
        }
        if ($document->answer === 'accepted' && $document->signature === null && ($image = $this->signature((int) $row->id, $row->signature ?? null)) !== null) {
            $document->signature = $image;
            $this->done['Signatures added']++;
        }
    }

    /**
     * The import joined a line's name and long description and cut both at 200 characters. Lines that still read
     * exactly like that get their own fields back; a document whose lines someone changed stays as it is.
     */
    private function lines(Connection $legacy, SalesDocument $document, string $kind, int $id): void
    {
        $prefix = $this->option('prefix');
        $rows = $legacy->table($prefix.'itemable')->where('rel_type', $kind)->where('rel_id', $id)->orderBy('item_order')->orderBy('id')->limit(40)->get();
        $items = $document->items ?? [];
        if ($rows->isEmpty() || $rows->count() !== count($items)) {
            return;
        }
        $new = [];
        foreach ($rows as $index => $row) {
            $item = $items[$index];
            $name = trim((string) ($row->description ?? ''));
            $details = $this->text($row->long_description ?? null, 5000);
            $joined = Str::limit(trim($name.(filled($row->long_description ?? null) ? ' — '.$this->asImported($row->long_description) : '')) ?: 'Item', 200, '…');
            $quantity = (float) ($row->qty ?? 1);
            // A quantity the new CRM can't hold was written into the text by the import.
            $odd = abs($quantity * 100 - round($quantity * 100)) >= 0.0001 || $quantity < 0.01 || $quantity > 100000;
            $label = $odd ? ' ('.rtrim(rtrim(number_format($quantity, 4, '.', ''), '0'), '.').' × '.number_format((float) ($row->rate ?? 0), 2).')' : '';
            $imported = $odd ? Str::limit($joined, 160, '…').$label : $joined;
            if (($item['description'] ?? null) !== $imported || isset($item['details']) || isset($item['unit']) || isset($item['optional'])) {
                return;
            }
            if ($name === '') {
                [$name, $details] = [Str::before((string) $details, "\n") ?: 'Item', str_contains((string) $details, "\n") ? trim(Str::after((string) $details, "\n")) : null];
            }
            $room = 200 - mb_strlen($label);
            if (mb_strlen($name) > $room) {
                $details = Str::limit(trim($name."\n".$details), 5000, '');
                $name = Str::limit($name, $room - 1, '…');
            }
            $item['description'] = $name.$label;
            if (filled($details)) {
                $item['details'] = $details;
            }
            if (($unit = $this->text($row->unit ?? null, 20)) !== null) {
                $item['unit'] = $unit;
            }
            if ((int) ($row->is_optional ?? 0) === 1) {
                $item['optional'] = true;
                $item['selected'] = (int) ($row->is_selected ?? 1) === 1;
            }
            $new[] = $item;
        }
        if ($new !== $items) {
            $document->items = $new;
            $this->done['Documents with full line texts']++;
        }
    }

    /** The legacy CRM keeps signatures as PNG files in uploads/estimates/{id}/. */
    private function signature(int $id, mixed $file): ?string
    {
        $name = basename((string) $file);
        $path = $name === '' || $this->option('uploads') === null ? null : rtrim((string) $this->option('uploads'), '/')."/estimates/{$id}/{$name}";
        if ($path === null || ! is_file($path) || filesize($path) > 200_000) {
            return null;
        }
        $bytes = (string) file_get_contents($path);
        $size = @getimagesizefromstring($bytes);

        return $size !== false && $size[2] === IMAGETYPE_PNG ? 'data:image/png;base64,'.base64_encode($bytes) : null;
    }

    private function address(object $row, string $type): ?string
    {
        $part = fn (string $name): string => trim(strip_tags(str_ireplace(['<br>', '<br/>', '<br />'], "\n", (string) ($row->{"{$type}_{$name}"} ?? ''))));
        $town = trim(implode(', ', array_filter([$part('city'), trim($part('state').' '.$part('zip'))])));

        return $this->text(implode("\n", array_filter([$part('street'), $town])), 500);
    }

    /** A long description the way the import wrote it into the line. */
    private function asImported(mixed $html): string
    {
        return trim(html_entity_decode(strip_tags((string) preg_replace('/<br\s*\/?>|<\/p>/i', "\n", (string) $html)), ENT_QUOTES | ENT_HTML5));
    }

    private function text(mixed $value, int $max): ?string
    {
        $text = trim(SafeHtml::typed((string) $value));

        return $text === '' ? null : Str::limit($text, $max, '');
    }

    /** Legacy times are the office's own; ours are UTC. */
    private function date(mixed $value): ?CarbonImmutable
    {
        return is_string($value) && preg_match('/^(19[89]|20[0-3])\d-/', $value) === 1 ? CarbonImmutable::parse($value, LegacyImporter::TIMEZONE)->utc() : null;
    }
}
