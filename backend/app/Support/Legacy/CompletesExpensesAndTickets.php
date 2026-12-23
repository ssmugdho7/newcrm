<?php

namespace App\Support\Legacy;

use App\Http\Controllers\Api\V1\ExpenseCategoryController;
use App\Http\Controllers\Api\V1\ExpenseController;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\SupportService;
use App\Models\SupportTicket;
use Illuminate\Support\Str;

/** The expenses and support tickets part of crm:complete-legacy-records. Everything only fills in what is empty here. */
trait CompletesExpensesAndTickets
{
    private const METHOD_WORDS = ['card' => 'card', 'visa' => 'card', 'master' => 'card', 'amex' => 'card', 'check' => 'check', 'cheque' => 'check', 'cash' => 'cash', 'bank' => 'bank_transfer', 'transfer' => 'bank_transfer', 'ach' => 'bank_transfer', 'zelle' => 'bank_transfer', 'wire' => 'bank_transfer'];

    /** The import wrote the reference and an unknown category into the note. Here they get their own place, and the tax and payment method come along. */
    private function expenses(): void
    {
        $this->done += ['Expenses with their own category' => 0, 'Expenses with their reference' => 0, 'Expenses with how they were paid' => 0, 'Expenses with their tax' => 0];
        if (! $this->has('expenses')) {
            return;
        }
        $names = $this->has('expenses_categories') ? $this->legacy->table($this->option('prefix').'expenses_categories')->pluck('name', 'id') : collect();
        $modes = $this->has('payment_modes') ? $this->legacy->table($this->option('prefix').'payment_modes')->pluck('name', 'id') : collect();
        $rates = $this->has('taxes') ? $this->legacy->table($this->option('prefix').'taxes')->get()->keyBy('id') : collect();
        $expenses = $this->targets('expenses');
        foreach ($this->rows('expenses', 'id') as $row) {
            $record = Expense::withTrashed()->find($expenses[$row->id] ?? 0);
            if ($record === null) {
                continue;
            }
            $lines = preg_split('/\R/', (string) $record->notes) ?: [];
            $name = Str::limit(Str::squish((string) ($names[$row->category ?? 0] ?? '')), 80, '');
            // Only as long as the note still says what the import wrote: afterwards somebody chose here.
            if ($name !== '' && $record->category === 'other' && in_array("Legacy category: {$names[$row->category]}", $lines, true)) {
                $category = ExpenseCategory::query()->where('name', $name)->first();
                if ($category === null) {
                    $category = new ExpenseCategory(['name' => $name, 'position' => (int) ExpenseCategory::max('position') + 1]);
                    $category->forceFill(['key' => ExpenseCategoryController::key($name)])->save();
                }
                $record->category = $category->key;
                $lines = array_diff($lines, ["Legacy category: {$names[$row->category]}"]);
                $this->done['Expenses with their own category']++;
            }
            $reference = trim((string) ($row->reference_no ?? ''));
            if ($reference !== '' && $record->reference === null && in_array("Reference: {$row->reference_no}", $lines, true)) {
                $record->reference = Str::limit($reference, 100, '');
                $lines = array_diff($lines, ["Reference: {$row->reference_no}"]);
                $this->done['Expenses with their reference']++;
            }
            $method = Str::lower((string) ($modes[$row->paymentmode ?? ''] ?? ''));
            if ($method !== '' && $record->payment_method === null) {
                $record->payment_method = collect(self::METHOD_WORDS)->first(fn (string $value, string $word): bool => str_contains($method, $word), 'other');
                $this->done['Expenses with how they were paid']++;
            }
            $taxes = collect([$row->tax ?? 0, $row->tax2 ?? 0])->map(fn (mixed $id): ?object => $rates[$id] ?? null)->filter()
                ->map(fn (object $tax): array => ['name' => Str::limit((string) $tax->name, 60, ''), 'rate_milli' => (int) round((float) $tax->taxrate * 1000)])->values()->all();
            if ($taxes !== [] && $record->taxes === null) {
                $record->forceFill(array_diff_key(ExpenseController::amounts($record->amount_cents, $taxes, true), ['amount_cents' => true]));
                $this->done['Expenses with their tax']++;
            }
            $record->notes = trim(implode("\n", $lines)) ?: null;
            $record->timestamps = false;
            $record->saveQuietly();
        }
    }

    private function tickets(): void
    {
        $this->done += ['Tickets with their service, project or copies' => 0];
        if (! $this->has('tickets')) {
            return;
        }
        $services = $this->has('services') ? $this->legacy->table($this->option('prefix').'services')->pluck('name', 'serviceid') : collect();
        [$tickets, $projects] = [$this->targets('tickets'), $this->targets('projects')];
        foreach ($this->rows('tickets', 'ticketid') as $row) {
            $record = SupportTicket::withTrashed()->with('customerAccount')->find($tickets[$row->ticketid] ?? 0);
            if ($record === null) {
                continue;
            }
            $service = Str::limit(Str::squish((string) ($services[$row->service ?? 0] ?? '')), 80, '');
            $values = array_filter([
                'support_service_id' => $record->support_service_id === null && $service !== '' ? SupportService::query()->firstOrCreate(['name' => $service])->id : null,
                'project_id' => $record->project_id === null ? $projects[$row->project_id ?? 0] ?? null : null,
                'cc' => $record->cc === null ? collect(explode(',', (string) ($row->cc ?? '')))->map(fn (string $email): string => Str::lower(trim($email)))
                    ->filter(fn (string $email): bool => filter_var($email, FILTER_VALIDATE_EMAIL) !== false)->unique()->take(10)->values()->all() : null,
                'merged_into_id' => $record->merged_into_id === null ? $tickets[$row->merged_ticket_id ?? 0] ?? null : null,
            ]);
            if ($values !== []) {
                $record->timestamps = false;
                $record->forceFill($values)->saveQuietly();
                $this->done['Tickets with their service, project or copies']++;
            }
        }
    }
}
