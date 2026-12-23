<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\BankFeed;
use App\Models\LedgerAccount;
use App\Models\LedgerCheck;
use App\Models\LedgerEntry;
use App\Models\LedgerLine;
use App\Models\LedgerReconciliation;
use App\Models\SalesPayment;
use App\Support\Bank\BankMatching;
use App\Support\BusinessDay;
use App\Support\Ledger\AccountTypes;
use App\Support\Ledger\LedgerPosting;
use App\Support\Ledger\LedgerReports;
use App\Support\Ledger\LedgerSettings;
use App\Support\Ledger\TableReports;
use App\Support\Permissions;
use App\Support\Phrases;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The accounting ledger (legacy "Accounting Hub"): chart of accounts, journal, reports and the
 * automatic posting settings. Reading needs accounting.view; any change needs accounting.manage.
 * Customers never reach it. Automatic entries change only through their invoice, credit note,
 * payment or expense.
 */
class AccountingController extends Controller
{
    // ----- Chart of accounts --------------------------------------------------------------

    public function accounts(): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        LedgerSettings::ensureSystemAccounts();
        $balances = LedgerReports::netByAccount(null, BusinessDay::date());
        $used = LedgerLine::query()->distinct()->pluck('ledger_account_id')->flip();
        $mapped = $this->mappedAccounts();

        return response()->json([
            'data' => LedgerReports::accounts()->map(fn (LedgerAccount $account): array => $this->presentAccount($account) + [
                'balance_cents' => (AccountTypes::debitNormal($account->type) ? 1 : -1) * ($balances[$account->id] ?? 0),
                'in_use' => $used->has($account->id) || isset($mapped[$account->id]),
            ])->all(),
            'meta' => ['types' => AccountTypes::catalog(), 'groups' => AccountTypes::GROUPS],
        ]);
    }

    public function storeAccount(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $account = new LedgerAccount;
        $account->fill($this->accountValues($request, null) + ['created_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->presentAccount($account)], 201);
    }

    public function updateAccount(Request $request, int $account): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerAccount::query()->findOrFail($account);
        $values = $this->accountValues($request, $record);
        if ($record->system_key !== null && isset($values['type']) && $values['type'] !== $record->type) {
            throw ValidationException::withMessages(['type' => 'Built-in accounts keep their type. Add a new account instead.']);
        }
        if (($values['active'] ?? true) === false && ($record->system_key !== null || isset($this->mappedAccounts()[$record->id]))) {
            throw ValidationException::withMessages(['active' => 'Invoices, payments or expenses post to this account. Choose another one in Accounting settings first.']);
        }
        $record->fill($values)->save();

        return response()->json(['data' => $this->presentAccount($record)]);
    }

    public function destroyAccount(int $account): Response
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerAccount::query()->findOrFail($account);
        abort_if($record->system_key !== null || isset($this->mappedAccounts()[$record->id]), 409, 'Automatic posting uses this account.');
        abort_if($record->lines()->exists() || $record->children()->exists(), 409, 'This account has entries or sub-accounts. Make it inactive instead.');
        abort_if(LedgerCheck::query()->where('ledger_account_id', $record->id)->exists() || LedgerReconciliation::query()->where('ledger_account_id', $record->id)->exists(), 409, 'Checks or reconciliations use this account. Make it inactive instead.');
        abort_if(BankFeed::query()->where('ledger_account_id', $record->id)->exists(), 409, 'A bank feed goes to this account. Make it inactive instead.');
        $record->delete();

        return response()->noContent();
    }

    // ----- Journal ------------------------------------------------------------------------

    public function entries(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $input = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'source' => ['nullable', Rule::in([...LedgerEntry::MANUAL, ...LedgerEntry::AUTOMATIC, ...LedgerEntry::RECORDS])],
            'account' => ['nullable', 'integer', 'min:1'],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $page = LedgerEntry::query()
            ->when($input['from'] ?? null, fn ($query, $from) => $query->where('entry_date', '>=', $from))
            ->when($input['to'] ?? null, fn ($query, $to) => $query->where('entry_date', '<', CarbonImmutable::parse($to)->addDay()->toDateString()))
            ->when($input['source'] ?? null, fn ($query, $source) => $query->where('source_type', $source))
            ->when($input['account'] ?? null, fn ($query, $account) => $query->whereHas('lines', fn ($lines) => $lines->where('ledger_account_id', $account)))
            ->when(filled($input['q'] ?? null), function ($query) use ($input): void {
                $term = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $input['q']).'%';
                $query->where(fn ($inner) => $inner->where('memo', 'like', $term)->orWhere('number', 'like', $term));
            })
            ->with(['lines.account', 'customerAccount:id,name', 'creator:id,name'])
            ->orderByDesc('entry_date')->orderByDesc('id')->paginate(25)->withQueryString();
        $payments = $this->paymentDocuments(collect($page->items()));

        return response()->json([
            'data' => collect($page->items())->map(fn (LedgerEntry $entry): array => $this->presentEntry($entry, $payments))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function showEntry(int $entry): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $record = LedgerEntry::query()->with(['lines.account', 'customerAccount:id,name', 'creator:id,name'])->findOrFail($entry);

        return response()->json(['data' => $this->presentEntry($record, $this->paymentDocuments(collect([$record])))]);
    }

    public function storeEntry(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        [$values, $lines] = $this->entryValues($request);
        $entry = DB::transaction(function () use ($request, $values, $lines): LedgerEntry {
            $entry = LedgerEntry::query()->create($values + ['created_by' => $request->user()->id]);
            if (blank($entry->number)) {
                $entry->forceFill(['number' => $this->nextNumber($entry->source_type)])->save();
            }
            $this->writeLines($entry, $lines);

            return $entry;
        });

        return response()->json(['data' => $this->presentEntry($entry->load(['lines.account', 'creator:id,name']), [])], 201);
    }

    public function updateEntry(Request $request, int $entry): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerEntry::query()->findOrFail($entry);
        abort_unless($record->isManual(), 409, 'This entry comes from a record. Change the record instead.');
        abort_if($record->isReconciled(), 409, 'This entry cleared in a finished reconciliation. Undo that reconciliation first.');
        [$values, $lines] = $this->entryValues($request, $record->source_type);
        DB::transaction(function () use ($record, $values, $lines): void {
            $record->fill(array_filter($values, fn ($value, string $key): bool => $key !== 'number' || filled($value), ARRAY_FILTER_USE_BOTH))->save();
            $this->writeLines($record, $lines);
        });

        return response()->json(['data' => $this->presentEntry($record->fresh(['lines.account', 'creator:id,name']), [])]);
    }

    public function destroyEntry(int $entry): Response
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerEntry::query()->findOrFail($entry);
        abort_unless($record->isManual(), 409, 'This entry comes from a record. Change the record instead.');
        abort_if($record->isReconciled(), 409, 'This entry cleared in a finished reconciliation. Undo that reconciliation first.');
        DB::transaction(function () use ($record): void {
            $record->delete();
            BankMatching::recheck($record->source_type, $record->id);
        });

        return response()->noContent();
    }

    // ----- Reports ------------------------------------------------------------------------

    public function report(Request $request, string $report): JsonResponse
    {
        return response()->json(['data' => $this->reportData($request, $report) + ['report' => $report]]);
    }

    /** One of the table reports as a file for Excel or Google Sheets. */
    public function reportCsv(Request $request, string $report): Response
    {
        $data = $this->reportData($request, $report);

        return response(TableReports::csv($data['tables']), 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="'.$report.'-'.($data['as_of'] ?? $data['from'].'-to-'.$data['to']).'.csv"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** @return array<string, mixed> */
    private function reportData(Request $request, string $report): array
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $input = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1990-01-01'],
            'to' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:2100-12-31'],
            'basis' => ['nullable', Rule::in(LedgerSettings::BASES)],
            'account' => ['nullable', 'integer', 'min:1'],
        ]);
        $today = BusinessDay::today();
        $to = $input['to'] ?? $today->toDateString();
        $from = $input['from'] ?? LedgerSettings::yearStart(CarbonImmutable::parse($to))->toDateString();
        if ($from > $to) {
            throw ValidationException::withMessages(['from' => 'The start date must be on or before the end date.']);
        }
        $basis = $input['basis'] ?? LedgerSettings::current()['basis'];

        return match ($report) {
            'profit-and-loss' => LedgerReports::profitAndLoss($from, $to, $basis),
            'balance-sheet' => LedgerReports::balanceSheet($to, $basis),
            'trial-balance' => LedgerReports::trialBalance($to, $basis),
            'general-ledger' => LedgerReports::generalLedger($from, $to, isset($input['account']) ? (int) $input['account'] : null),
            default => TableReports::make($report, $from, $to, $basis, isset($input['account']) ? (int) $input['account'] : null),
        };
    }

    // ----- Settings -----------------------------------------------------------------------

    public function settings(): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        LedgerSettings::ensureSystemAccounts();

        return response()->json(['data' => $this->presentSettings()]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $account = ['nullable', 'integer', Rule::exists('ledger_accounts', 'id')];
        $input = $request->validate([
            'basis' => ['required', Rule::in(LedgerSettings::BASES)],
            'year_start_month' => ['required', 'integer', 'between:1,12'],
            'auto' => ['required', 'array:'.implode(',', LedgerSettings::AUTO)],
            'auto.*' => ['boolean'],
            'accounts' => ['required', 'array:'.implode(',', array_keys(LedgerSettings::ROLES))],
            'accounts.*' => $account,
            'payment_methods' => ['sometimes', 'array:'.implode(',', array_keys(LedgerSettings::current()['payment_methods']))],
            'payment_methods.*' => $account,
            'expense_categories' => ['sometimes', 'array:'.implode(',', array_keys(LedgerSettings::current()['expense_categories']))],
            'expense_categories.*' => $account,
        ]);
        $groups = ['receivable' => ['asset'], 'sales' => ['income'], 'discounts' => ['income', 'expense'], 'sales_tax' => ['liability'], 'deposit' => ['asset'], 'expense' => ['expense'], 'paid_from' => ['asset', 'liability']];
        $types = LedgerAccount::query()->pluck('type', 'id');
        $check = function (string $field, ?int $id, array $allowed) use ($types): void {
            if ($id !== null && ! in_array(AccountTypes::group((string) $types[$id]), $allowed, true)) {
                throw ValidationException::withMessages([$field => 'Choose an account of the right kind ('.implode(' or ', array_map(fn (string $group): string => strtolower(AccountTypes::GROUPS[$group]), $allowed)).').']);
            }
        };
        foreach ($input['accounts'] as $role => $id) {
            $check("accounts.{$role}", $id === null ? null : (int) $id, $groups[$role]);
        }
        foreach ($input['payment_methods'] ?? [] as $method => $id) {
            $check("payment_methods.{$method}", $id === null ? null : (int) $id, ['asset']);
        }
        foreach ($input['expense_categories'] ?? [] as $category => $id) {
            $check("expense_categories.{$category}", $id === null ? null : (int) $id, ['expense']);
        }
        LedgerSettings::save($input, $request->user()->id);

        return response()->json(['data' => $this->presentSettings()]);
    }

    /** Posts every invoice, credit note, payment and expense again with the current settings. */
    public function rebuild(): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);

        return response()->json(['data' => ['posted' => LedgerPosting::rebuild()]]);
    }

    // ----- Helpers ------------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function accountValues(Request $request, ?LedgerAccount $account): array
    {
        $required = $account === null ? 'required' : 'sometimes';
        $input = $request->validate([
            'name' => [$required, 'string', 'max:120', Rule::unique('ledger_accounts', 'name')->ignore($account?->id)],
            'number' => ['nullable', 'string', 'max:20', 'regex:/^[A-Za-z0-9.\-]+$/', Rule::unique('ledger_accounts', 'number')->ignore($account?->id)],
            'type' => [$required, Rule::in(AccountTypes::keys())],
            'detail_type' => ['nullable', 'string', 'max:80'],
            'parent_id' => ['nullable', 'integer', Rule::exists('ledger_accounts', 'id')],
            'description' => ['nullable', 'string', 'max:500'],
            'active' => ['sometimes', 'boolean'],
        ], ['number.regex' => 'Use letters, digits, dots and dashes only.', 'name.unique' => 'Another account already has this name.', 'number.unique' => 'Another account already has this number.']);
        $input = array_map(fn ($value) => is_string($value) ? (trim($value) === '' ? null : trim($value)) : $value, $input);
        $type = $input['type'] ?? $account?->type;
        if (! empty($input['parent_id'])) {
            $parent = LedgerAccount::query()->find($input['parent_id']);
            if ($account !== null && ($parent->id === $account->id || $account->children()->exists())) {
                throw ValidationException::withMessages(['parent_id' => 'An account with sub-accounts can\'t become a sub-account.']);
            }
            if ($parent->parent_id !== null || $parent->type !== $type) {
                throw ValidationException::withMessages(['parent_id' => 'Choose a main account of the same type.']);
            }
        }
        if (array_key_exists('name', $input) && $input['name'] === null) {
            throw ValidationException::withMessages(['name' => 'Name the account.']);
        }

        return $input;
    }

    /**
     * @return array{0: array<string, mixed>, 1: list<array{account: int, debit: int, credit: int, description: ?string}>}
     */
    private function entryValues(Request $request, ?string $kind = null): array
    {
        $kind ??= $request->input('kind') === 'transfer' ? 'transfer' : 'journal';
        $active = Rule::exists('ledger_accounts', 'id')->where('active', true);
        $input = $request->validate([
            'entry_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1990-01-01', 'before_or_equal:2100-12-31'],
            'number' => ['nullable', 'string', 'max:60'],
            'memo' => ['nullable', 'string', 'max:500'],
        ] + ($kind === 'transfer' ? [
            'from_account_id' => ['required', 'integer', $active],
            'to_account_id' => ['required', 'integer', $active, 'different:from_account_id'],
            'amount_cents' => ['required', 'integer', 'min:1', 'max:99999999999'],
        ] : [
            'lines' => ['required', 'array', 'min:2', 'max:50'],
            'lines.*.account_id' => ['required', 'integer', $active],
            'lines.*.debit_cents' => ['required', 'integer', 'min:0', 'max:99999999999'],
            'lines.*.credit_cents' => ['required', 'integer', 'min:0', 'max:99999999999'],
            'lines.*.description' => ['nullable', 'string', 'max:255'],
        ]), [
            'to_account_id.different' => 'Choose two different accounts.',
            '*.exists' => 'Choose an active account.',
            'lines.*.account_id.exists' => 'Choose an active account on every line.',
        ]);

        if ($kind === 'transfer') {
            $lines = [
                ['account' => (int) $input['to_account_id'], 'debit' => (int) $input['amount_cents'], 'credit' => 0, 'description' => null],
                ['account' => (int) $input['from_account_id'], 'debit' => 0, 'credit' => (int) $input['amount_cents'], 'description' => null],
            ];
        } else {
            $lines = [];
            foreach ($input['lines'] as $index => $line) {
                $debit = (int) $line['debit_cents'];
                $credit = (int) $line['credit_cents'];
                if (($debit > 0) === ($credit > 0)) {
                    throw ValidationException::withMessages(["lines.{$index}.debit_cents" => 'Each line needs a debit or a credit, not both.']);
                }
                $lines[] = ['account' => (int) $line['account_id'], 'debit' => $debit, 'credit' => $credit, 'description' => filled($line['description'] ?? null) ? trim($line['description']) : null];
            }
            if (array_sum(array_column($lines, 'debit')) !== array_sum(array_column($lines, 'credit'))) {
                throw ValidationException::withMessages(['lines' => 'Debits and credits must add up to the same amount.']);
            }
        }

        return [[
            'entry_date' => $input['entry_date'],
            'source_type' => $kind,
            'number' => filled($input['number'] ?? null) ? trim($input['number']) : null,
            'memo' => filled($input['memo'] ?? null) ? trim($input['memo']) : null,
        ], $lines];
    }

    /** JE-00001 and up for journal entries, TR-00001 and up for transfers, counting only that kind. */
    private function nextNumber(string $kind): string
    {
        $prefix = $kind === 'transfer' ? 'TR-' : 'JE-';
        $last = LedgerEntry::query()->where('source_type', $kind)->where('number', 'like', $prefix.'%')->lockForUpdate()->pluck('number')
            ->map(fn (string $number): int => (int) substr($number, strlen($prefix)))->max() ?? 0;

        return $prefix.str_pad((string) ($last + 1), 5, '0', STR_PAD_LEFT);
    }

    /** @param list<array{account: int, debit: int, credit: int, description: ?string}> $lines */
    private function writeLines(LedgerEntry $entry, array $lines): void
    {
        LedgerPosting::rewriteLines($entry, $lines);
    }

    /** @return array<int, true> accounts that settings point automatic posting at */
    private function mappedAccounts(): array
    {
        $settings = LedgerSettings::current();
        $ids = array_filter([...array_values($settings['accounts']), ...array_values($settings['payment_methods']), ...array_values($settings['expense_categories'])]);

        return array_fill_keys(array_map('intval', $ids), true);
    }

    /**
     * Payment entries link to their invoice.
     *
     * @param  Collection<int, LedgerEntry>  $entries
     * @return array<int, int> payment id => invoice id
     */
    private function paymentDocuments($entries): array
    {
        $ids = $entries->where('source_type', 'payment')->pluck('source_id')->filter()->all();

        return $ids === [] ? [] : SalesPayment::withTrashed()->whereIn('id', $ids)->pluck('sales_document_id', 'id')->map(fn ($id): int => (int) $id)->all();
    }

    /** @return array<string, mixed> */
    private function presentAccount(LedgerAccount $account): array
    {
        return [
            'id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type,
            'group' => AccountTypes::group($account->type), 'detail_type' => $account->detail_type, 'parent_id' => $account->parent_id,
            'description' => $account->description, 'active' => $account->active, 'built_in' => $account->system_key !== null,
        ];
    }

    /**
     * @param  array<int, int>  $payments
     * @return array<string, mixed>
     */
    private function presentEntry(LedgerEntry $entry, array $payments): array
    {
        $link = match ($entry->source_type) {
            'invoice', 'credit_note' => ['kind' => 'sales', 'id' => $entry->source_id],
            'payment' => isset($payments[$entry->source_id]) ? ['kind' => 'sales', 'id' => $payments[$entry->source_id]] : null,
            'expense' => ['kind' => 'expense', 'id' => $entry->source_id],
            'check' => ['kind' => 'check', 'id' => $entry->source_id],
            'bank' => ['kind' => 'bank', 'id' => $entry->source_id],
            default => null,
        };

        return [
            'id' => $entry->id, 'date' => $entry->entry_date->toDateString(), 'source_type' => $entry->source_type, 'source_id' => $entry->source_id,
            'link' => $link, 'manual' => $entry->isManual(), 'number' => Phrases::book($entry->number, $entry->isManual()), 'memo' => Phrases::book($entry->memo, $entry->isManual()),
            'customer' => $entry->customerAccount ? ['id' => $entry->customerAccount->id, 'name' => $entry->customerAccount->name] : null,
            'created_by' => $entry->creator?->name,
            'total_cents' => (int) $entry->lines->sum('debit_cents'),
            'lines' => $entry->lines->map(fn (LedgerLine $line): array => [
                'id' => $line->id, 'debit_cents' => $line->debit_cents, 'credit_cents' => $line->credit_cents, 'description' => Phrases::book($line->description, $entry->isManual()), 'reconciled' => $line->reconciliation_id !== null,
                'account' => ['id' => $line->account->id, 'name' => $line->account->name, 'number' => $line->account->number, 'type' => $line->account->type],
            ])->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function presentSettings(): array
    {
        $settings = LedgerSettings::current();
        $settings['effective'] = collect(array_keys(LedgerSettings::ROLES))->mapWithKeys(fn (string $role): array => [$role => LedgerSettings::account($role)])->all();

        return $settings + [
            'accounts_list' => LedgerReports::accounts()->map(fn (LedgerAccount $account): array => ['id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type, 'group' => AccountTypes::group($account->type), 'active' => $account->active])->all(),
        ];
    }
}
