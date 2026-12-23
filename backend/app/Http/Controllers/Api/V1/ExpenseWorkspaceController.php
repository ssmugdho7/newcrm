<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\Project;
use App\Support\Bank\BankCsv;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\CsvTable;
use App\Support\ExpenseInvoice;
use App\Support\ExpenseList;
use App\Support\Permissions;
use App\Support\Phrases;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** The Expenses page around the expenses themselves, as in the legacy CRM: totals per year, the CSV file, changing many at once, import, and charging one to the customer. */
class ExpenseWorkspaceController extends Controller
{
    public const MAX_ROWS = 2000;

    private const EXPORT_LIMIT = 5000;

    /** Column headings we recognise, lower-cased. */
    private const HEADINGS = [
        'date' => 'date', 'expense date' => 'date', 'amount' => 'amount', 'total' => 'amount', 'category' => 'category', 'expense category' => 'category',
        'name' => 'title', 'expense name' => 'title', 'title' => 'title', 'description' => 'title', 'note' => 'notes', 'notes' => 'notes', 'vendor' => 'vendor', 'supplier' => 'vendor',
        'customer' => 'customer', 'client' => 'customer', 'project' => 'project', 'reference' => 'reference', 'reference #' => 'reference', 'reference no' => 'reference',
        'payment mode' => 'method', 'payment method' => 'method', 'paid with' => 'method', 'billable' => 'billable',
    ];

    private const METHOD_NAMES = ['card' => 'card', 'credit card' => 'card', 'debit card' => 'card', 'bank' => 'bank_transfer', 'bank transfer' => 'bank_transfer', 'transfer' => 'bank_transfer', 'ach' => 'bank_transfer', 'zelle' => 'bank_transfer',
        'check' => 'check', 'cheque' => 'check', 'cash' => 'cash', 'other' => 'other'];

    public function summary(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $year = $request->validate(['year' => ['nullable', 'integer', 'between:2000,2100']])['year'] ?? null;
        $of = function (?string $state) use ($year): array {
            $query = Expense::query();
            if ($year !== null) {
                ExpenseList::year($query, (int) $year);
            }
            if ($state !== null) {
                ExpenseList::state($query, $state);
            }

            return ['count' => (clone $query)->count(), 'cents' => (int) $query->sum('amount_cents')];
        };
        [$first, $last] = [Expense::query()->min('spent_on'), Expense::query()->max('spent_on')];
        $now = BusinessDay::today()->year;

        return response()->json(['data' => [
            'total' => $of(null),
            'states' => collect(ExpenseList::STATES)->mapWithKeys(fn (string $state): array => [$state => $of($state)]),
            'years' => range(max($now, (int) substr((string) $last, 0, 4)), min($now, $first === null ? $now : (int) substr((string) $first, 0, 4))),
        ]]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(ExpenseList::rules() + ['ids' => ['sometimes', 'array', 'list', 'max:500'], 'ids.*' => ['integer']]);
        $query = Expense::query()->with(ExpenseController::RELATIONS);
        ExpenseList::apply($query, $input);
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        ExpenseList::sort($query, $input);
        $names = ExpenseCategory::names();
        $lines = [['#', 'Category', 'Amount', 'Tax', 'Name', 'Vendor', 'Date', 'Project', 'Customer', 'Billable', 'Invoice', 'Reference', 'Payment method', 'Paid with', 'Receipts', 'Notes']];
        foreach ($query->limit(self::EXPORT_LIMIT)->get() as $row) {
            $lines[] = [$row->id, $names[$row->category] ?? $row->category, number_format($row->amount_cents / 100, 2, '.', ''), number_format($row->tax_cents / 100, 2, '.', ''), $row->title, $row->vendor, $row->spent_on->toDateString(),
                $row->project?->name, $row->customerAccount?->name, $row->billable ? 'Yes' : 'No', $row->invoice()?->number(), $row->reference, $row->payment_method ? ucfirst(str_replace('_', ' ', $row->payment_method)) : null,
                $row->paidFrom?->name, $row->files->pluck('name')->implode(', '), $row->notes];
        }

        return CsvFile::download('expenses', $lines);
    }

    /** Changes many expenses at once. One that is on an invoice can't stop being billable, so it stays as it is and is counted. */
    public function bulk(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'ids' => ['required', 'array', 'list', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
            'delete' => ['sometimes', 'boolean'],
            'confirmation' => ['required_if_accepted:delete', Rule::in(['DELETE'])],
            'category' => ['sometimes', 'required', Rule::exists('expense_categories', 'key')],
            'billable' => ['sometimes', 'boolean'],
            'payment_method' => ['sometimes', 'required', Rule::in(Expense::METHODS)],
            'paid_from_account_id' => ['sometimes', 'required', 'integer', Rule::exists('ledger_accounts', 'id')->whereIn('type', Expense::PAID_WITH)->where('active', true)],
        ]);
        $values = array_diff_key($input, array_flip(['ids', 'delete', 'confirmation']));
        if ($values === [] && ! ($input['delete'] ?? false)) {
            throw ValidationException::withMessages(['ids' => 'Choose what to change.']);
        }
        $user = $request->user();
        [$changed, $kept] = DB::transaction(function () use ($input, $values, $user): array {
            [$changed, $kept] = [0, 0];
            foreach (Expense::query()->with('billedDocument')->whereKey($input['ids'])->orderBy('id')->lockForUpdate()->get() as $expense) {
                if ($input['delete'] ?? false) {
                    $expense->moveToTrash($user);
                } elseif (($values['billable'] ?? true) === false && ($expense->invoice() !== null || $expense->repeat_invoice)) {
                    $kept++;

                    continue;
                } else {
                    $expense->forceFill($values)->save();
                }
                $changed++;
            }

            return [$changed, $kept];
        });

        return response()->json(['data' => ['changed' => $changed, 'kept' => $kept]]);
    }

    /** Makes a draft invoice of a billable expense. */
    public function invoice(Request $request, int $expense): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $document = DB::transaction(function () use ($request, $expense) {
            $record = Expense::query()->lockForUpdate()->findOrFail($expense);
            abort_if($record->invoice() !== null, 409, 'This expense is already on an invoice.');
            abort_if(! $record->billable || $record->customer_account_id === null, 409, 'Choose a customer and mark the expense as billable first.');

            return ExpenseInvoice::draft($record, $request->user());
        }, 3);

        return response()->json(['data' => ['id' => $document->id]], 201);
    }

    /** Reads a spreadsheet saved as CSV. With dry_run it only says what would be added. */
    public function import(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'file' => ['required', 'file', 'max:2048', 'mimetypes:text/plain,text/csv,application/csv,application/vnd.ms-excel'],
            // For rows without a category, or with one that isn't on the list.
            'category' => ['required', Rule::exists('expense_categories', 'key')],
            'dry_run' => ['sometimes', 'boolean'],
        ]);
        [$columns, $rows] = CsvTable::read($request->file('file')->getRealPath(), self::HEADINGS, self::MAX_ROWS);
        abort_if(array_diff(['date', 'amount', 'title'], $columns) !== [], 422, 'The file needs Date, Amount and Name columns.');
        abort_if(count($rows) > self::MAX_ROWS, 422, 'Import up to '.self::MAX_ROWS.' expenses at a time.');
        $key = fn (string $name): string => Str::lower(Str::squish($name));
        $categories = collect(ExpenseCategory::names())->mapWithKeys(fn (string $name, string $id): array => [$key($name) => $id]);
        // A name that two customers share says nothing about which of them it is.
        $unique = fn (Builder $query) => $query->get(['id', 'name'])->groupBy(fn ($row): string => $key($row->name))->filter(fn ($group): bool => $group->count() === 1)->map(fn ($group): int => $group[0]->id);
        [$customers, $projects] = [$unique(CustomerAccount::query()), $unique(Project::query())];
        $owners = Project::query()->pluck('customer_account_id', 'id');
        [$ready, $skipped] = [[], []];
        foreach ($rows as $line => $cells) {
            $values = CsvTable::values($columns, $cells);
            if ($values === []) {
                continue;
            }
            [$day, $cents, $title] = [BankCsv::date($values['date'] ?? ''), BankCsv::cents($values['amount'] ?? ''), $values['title'] ?? ''];
            $customer = isset($values['customer']) ? $customers[$key($values['customer'])] ?? false : null;
            $project = isset($values['project']) ? $projects[$key($values['project'])] ?? false : null;
            $error = match (true) {
                $title === '' => 'It has no name.',
                $day === null || $day > BusinessDay::today()->addYear()->toDateString() || $day <= '2000-01-01' => 'The date can’t be read. Use a date like 3/14/2026.',
                $cents === null || $cents <= 0 => 'The amount can’t be read. Use an amount like 149.99.',
                $customer === false => 'No customer has exactly this name, or several do.',
                $project === false => 'No project has exactly this name, or several do.',
                $project !== null && $customer !== null && (int) $owners[$project] !== $customer => 'The project belongs to another customer.',
                default => null,
            };
            if ($error !== null) {
                $skipped[] = ['row' => $line, 'name' => Str::limit($title, 60), 'reason' => Phrases::error($error)];

                continue;
            }
            $ready[] = [
                'title' => Str::limit($title, 157), 'spent_on' => $day, 'amount_cents' => $cents, 'category' => $categories[$key($values['category'] ?? '')] ?? $input['category'],
                'vendor' => isset($values['vendor']) ? Str::limit($values['vendor'], 117) : null, 'notes' => isset($values['notes']) ? Str::limit($values['notes'], 2990) : null,
                'reference' => isset($values['reference']) ? Str::limit($values['reference'], 97) : null, 'payment_method' => self::METHOD_NAMES[$key($values['method'] ?? '')] ?? null,
                'billable' => in_array($key($values['billable'] ?? ''), ['yes', 'y', '1', 'true', 'billable'], true),
                'customer_account_id' => $customer ?? ($project !== null ? $owners[$project] : null), 'project_id' => $project, 'recorded_by' => $request->user()->id,
            ];
        }
        $save = ! ($input['dry_run'] ?? false);
        if ($save) {
            DB::transaction(function () use ($ready): void {
                foreach ($ready as $values) {
                    (new Expense)->forceFill($values)->save();
                }
            });
        }

        return response()->json(['data' => ['dry_run' => ! $save, 'ready' => count($ready), 'total_cents' => array_sum(array_column($ready, 'amount_cents')), 'created' => $save ? count($ready) : 0,
            'skipped' => array_slice($skipped, 0, 200), 'skipped_count' => count($skipped), 'columns' => array_values(array_unique(array_filter($columns)))]]);
    }
}
