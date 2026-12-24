<?php

namespace App\Console\Commands;

use App\Models\Agreement;
use App\Models\SalesDocument;
use App\Support\AgreementMerge;
use App\Support\Legacy\ReadsLegacyLines;
use App\Support\LineItems;
use App\Support\SafeHtml;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

/**
 * Brings over what the import left behind on proposals: the priced lines (it wrote them into the text as a list),
 * the date, who it is assigned to and written to, whether comments are on, and "open" or "revised". It only fills in
 * what is empty here and corrects a value only where the import took the down payment for it, so it is safe on the
 * live CRM and a repeat changes nothing.
 */
#[Signature('crm:complete-legacy-proposals
    {--connection=legacy : Database connection holding a restored COPY of the legacy database}
    {--prefix=tbl : Legacy table prefix}
    {--dry-run : Show what would change and save nothing}')]
#[Description('Fill in the lines and details of proposals imported from the legacy CRM, where they are empty')]
class CompleteLegacyProposals extends Command
{
    use ReadsLegacyLines;

    private const STAGES = [1 => 'open', 5 => 'revised'];

    /** @var array<string, int> */
    private array $done = ['Values corrected' => 0, 'Proposals with their lines' => 0, 'Dates filled in' => 0, 'People assigned' => 0, 'Written-to details filled in' => 0, 'Marked open or revised' => 0, 'Comments turned off' => 0];

    public function handle(): int
    {
        $name = (string) $this->option('connection');
        if ($name === config('database.default')) {
            $this->error('The legacy connection must be a separate copy, not this application\'s own database.');

            return self::FAILURE;
        }
        DB::beginTransaction();
        try {
            $this->proposals(DB::connection($name));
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

    private function proposals(Connection $legacy): void
    {
        $target = fn (string $source) => DB::table('legacy_records')->where('source', $source)->pluck('target_id', 'source_id');
        [$records, $staff] = [$target('proposals'), $target('staff')];
        foreach ($legacy->table($this->option('prefix').'proposals')->orderBy('id')->get() as $row) {
            $proposal = isset($records[$row->id]) ? Agreement::query()->where('kind', 'proposal')->find($records[$row->id]) : null;
            if ($proposal === null) {
                continue;
            }
            $proposal->timestamps = false;
            if ($proposal->proposal_date === null && preg_match('/^(19[89]|20[0-3])\d-\d\d-\d\d/', (string) ($row->date ?? ''), $day) === 1) {
                $proposal->proposal_date = $day[0];
                $this->done['Dates filled in']++;
            }
            if ($proposal->assigned_to === null && isset($staff[(int) ($row->assigned ?? 0)])) {
                $proposal->assigned_to = $staff[(int) $row->assigned];
                $this->done['People assigned']++;
            }
            if ($proposal->stage === null && $proposal->status === 'sent' && $proposal->revision === 1 && isset(self::STAGES[(int) ($row->status ?? 0)])) {
                $proposal->stage = self::STAGES[(int) $row->status];
                $this->done['Marked open or revised']++;
            }
            if ($proposal->allow_comments && $proposal->revision === 1 && (int) ($row->allow_comments ?? 1) === 0) {
                $proposal->allow_comments = false;
                $this->done['Comments turned off']++;
            }
            $this->recipient($proposal, $row);
            $this->value($proposal, $row);
            if ($proposal->items === null && $proposal->revision === 1) {
                $this->lines($legacy, $proposal, $row);
            }
            $proposal->isDirty() && $proposal->saveQuietly();
        }
    }

    /**
     * With a down payment, the legacy CRM kept that in "total" and the price in "sc_contract_total". The import read
     * "total". Its value is corrected as long as nobody changed it here and the old amounts add up to the price.
     */
    private function value(Agreement $proposal, object $row): void
    {
        $price = $this->cents($row->sc_contract_total ?? 0);
        $downPayment = $this->cents($row->total ?? 0);
        if ($price <= 0 || $price === $downPayment || $proposal->revision !== 1 || $proposal->value_cents !== $downPayment || $price !== $this->sum($this->totals($row))) {
            return;
        }
        $proposal->value_cents = $price;
        $this->done['Values corrected']++;
        $this->line("{$proposal->number()}: value corrected from ".LineItems::money($downPayment).' to '.LineItems::money($price).'.');
    }

    /** @return array{subtotal_cents: int, discount_cents: int, tax_cents: int, adjustment_cents: int} */
    private function totals(object $row): array
    {
        return ['subtotal_cents' => $this->cents($row->subtotal ?? 0), 'discount_cents' => $this->cents($row->discount_total ?? 0),
            'tax_cents' => $this->cents($row->total_tax ?? 0), 'adjustment_cents' => $this->cents($row->adjustment ?? 0)];
    }

    /** @param  array{subtotal_cents: int, discount_cents: int, tax_cents: int, adjustment_cents: int}  $totals */
    private function sum(array $totals): int
    {
        return $totals['subtotal_cents'] - $totals['discount_cents'] + $totals['tax_cents'] + $totals['adjustment_cents'];
    }

    private function cents(mixed $amount): int
    {
        return (int) round((float) $amount * 100);
    }

    /** Only what differs from the customer's (or lead's) own details, which the proposal uses by itself. */
    private function recipient(Agreement $proposal, object $row): void
    {
        if (array_filter([$proposal->to_name, $proposal->to_email, $proposal->to_phone, $proposal->to_address]) !== []) {
            return;
        }
        $own = AgreementMerge::recipient($proposal);
        $part = fn (string $name): string => trim((string) $this->text($row->{$name} ?? null, 300));
        $town = trim(implode(', ', array_filter([$part('city'), trim($part('state').' '.$part('zip'))])));
        $email = filter_var($part('email'), FILTER_VALIDATE_EMAIL) ?: '';
        $plain = fn (string $value): string => (string) preg_replace('/[^a-z0-9@]/', '', strtolower($value));
        $any = false;
        foreach (['name' => [$part('proposal_to'), 160], 'email' => [$email, 254], 'phone' => [$part('phone'), 40], 'address' => [implode("\n", array_filter([$part('address'), $town])), 500]] as $key => [$value, $max]) {
            if ($value !== '' && $plain($value) !== $plain($own[$key])) {
                $proposal->{"to_{$key}"} = $this->text($value, $max);
                $any = true;
            }
        }
        $this->done['Written-to details filled in'] += $any ? 1 : 0;
    }

    private function lines(Connection $legacy, Agreement $proposal, object $row): void
    {
        $rows = $legacy->table($this->option('prefix').'itemable')->where('rel_type', 'proposal')->where('rel_id', $row->id)->orderBy('item_order')->orderBy('id')->limit(100)->get();
        if ($rows->isEmpty()) {
            return;
        }
        $items = [];
        $listed = [];
        foreach ($rows as $line) {
            $odd = $this->quantityLabel($line) !== '';
            $quantity = $odd ? 1 : round((float) ($line->qty ?? 1), 2);
            $cents = (int) round(($odd ? (float) $line->qty : 1) * (float) ($line->rate ?? 0) * 100);
            $taxes = $this->taxes($legacy, (int) $line->id);
            $items[] = $this->lineTexts($line) + ['quantity' => $quantity == floor($quantity) ? (int) $quantity : $quantity, 'unit_cents' => $cents] + ($taxes === [] ? [] : ['taxes' => $taxes]);
            $listed[] = "- {$this->importedDescription($line)} (".end($items)['quantity'].' × '.number_format($cents / 100, 2).')';
        }
        $totals = $this->totals($row);
        if ($this->sum($totals) !== $proposal->value_cents || SalesDocument::totals($items, 0, 0)['subtotal_cents'] !== $totals['subtotal_cents'] || min(array_column($items, 'unit_cents')) < 0) {
            $this->warn("{$proposal->number()}: its old lines don't add up to its total, so they stay in its text.");

            return;
        }
        // The import wrote the lines into the text as a list. That list makes way for the table.
        $source = $this->withoutList((string) $proposal->content, $proposal->content_format, implode("\n", array_slice($listed, 0, 40)), $row->content ?? '');
        if ($source === null) {
            $this->warn("{$proposal->number()}: the list of lines was not found in its text, so nothing was changed there. Add the lines by hand.");

            return;
        }
        $percent = (int) round(((float) ($row->discount_percent ?? 0)) * 100);
        $proposal->forceFill($totals + ['items' => $items, 'discount_percent_bp' => $percent > 0 && SalesDocument::percentOf($totals['subtotal_cents'], $percent) === $totals['discount_cents'] ? $percent : null]);
        if ($proposal->status === 'draft') {
            $proposal->content = $source;
        } else {
            // Only the lines change in a text that was sent or signed: the rest stays word for word.
            $table = $proposal->content_format === 'html' ? LineItems::html($proposal) : LineItems::text($proposal);
            $proposal->forceFill(['source_content' => $source, 'content' => str_ireplace('{proposal_items}', $table, $source)]);
        }
        $this->done['Proposals with their lines']++;
    }

    /** @return list<array{name: string, rate_milli: int}> */
    private function taxes(Connection $legacy, int $line): array
    {
        $table = $this->option('prefix').'item_tax';
        if (! Schema::connection($legacy->getName())->hasTable($table)) {
            return [];
        }

        return $legacy->table($table)->where('itemid', $line)->where('rel_type', 'proposal')->orderBy('id')->limit(3)->get()
            ->map(fn (object $tax): array => ['name' => $this->text($tax->taxname ?? null, 60) ?? 'Tax', 'rate_milli' => max(0, min(100000, (int) round(((float) ($tax->taxrate ?? 0)) * 1000)))])
            ->unique(fn (array $tax): string => $tax['name'].'|'.$tax['rate_milli'])->values()->all();
    }

    /** The text with {proposal_items} where the import put its list, or without a list it added at the end. */
    private function withoutList(string $content, string $format, string $list, mixed $legacy): ?string
    {
        $asked = str_contains(strtolower((string) $legacy), '{proposal_items}');
        if ($format === 'html') {
            $clean = SafeHtml::document('<p>'.nl2br(e($list)).'</p>');
            $added = SafeHtml::document('<h3>Items</h3><p>'.nl2br(e($list)).'</p>');
            if (! $asked && str_contains($content, $added)) {
                return trim(str_replace($added, '', $content));
            }

            return str_contains($content, $clean) ? str_replace($clean, '{proposal_items}', $content) : null;
        }
        if (! $asked && str_contains($content, "Items\n".$list)) {
            return trim(str_replace("Items\n".$list, '', $content));
        }

        return str_contains($content, $list) ? str_replace($list, '{proposal_items}', $content) : null;
    }
}
