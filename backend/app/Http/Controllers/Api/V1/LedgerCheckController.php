<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\LedgerAccount;
use App\Models\LedgerCheck;
use App\Models\LedgerEntry;
use App\Models\Vendor;
use App\Support\Ledger\AccountTypes;
use App\Support\Ledger\CheckWords;
use App\Support\Ledger\LedgerPosting;
use App\Support\Ledger\LedgerReports;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Checks written from a bank account. Reading needs accounting.view; writing, changing and voiding
 * need accounting.manage. Each issued check posts its own journal entry.
 */
class LedgerCheckController extends Controller
{
    /** The number a bank account's first check gets when none was written here yet. */
    public const FIRST_NUMBER = 1001;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $input = $request->validate([
            'account' => ['nullable', 'integer', 'min:1'],
            'status' => ['nullable', Rule::in(['issued', 'void'])],
            'q' => ['nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $page = LedgerCheck::query()->with('bank:id,name,number')
            ->when($input['account'] ?? null, fn ($query, $account) => $query->where('ledger_account_id', $account))
            ->when($input['status'] ?? null, fn ($query, $status) => $query->where('status', $status))
            ->when(filled($input['q'] ?? null), function ($query) use ($input): void {
                $term = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $input['q']).'%';
                $query->where(fn ($inner) => $inner->where('payee', 'like', $term)->orWhere('memo', 'like', $term)
                    ->orWhere('check_number', ctype_digit($input['q']) ? (int) $input['q'] : -1));
            })
            ->orderByDesc('check_date')->orderByDesc('check_number')->paginate(25)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (LedgerCheck $check): array => $this->present($check, false))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()] + $this->options(),
        ]);
    }

    public function show(int $check): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        $record = LedgerCheck::query()->with(['bank:id,name,number', 'creator:id,name', 'vendor:id,name'])->findOrFail($check);

        return response()->json(['data' => $this->present($record, true), 'meta' => $this->options()]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $check = DB::transaction(function () use ($request): LedgerCheck {
            $values = $this->values($request, null);
            $check = LedgerCheck::query()->create($values + ['status' => 'issued', 'created_by' => $request->user()->id]);
            LedgerPosting::syncCheck($check);

            return $check;
        });

        return response()->json(['data' => $this->present($check->fresh(['bank:id,name,number', 'creator:id,name', 'vendor:id,name']), true)], 201);
    }

    public function update(Request $request, int $check): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerCheck::query()->findOrFail($check);
        abort_if($record->isVoid(), 409, 'This check is void.');
        $this->guardReconciled($record);
        DB::transaction(function () use ($request, $record): void {
            $record->fill($this->values($request, $record))->save();
            LedgerPosting::syncCheck($record);
        });

        return response()->json(['data' => $this->present($record->fresh(['bank:id,name,number', 'creator:id,name', 'vendor:id,name']), true)]);
    }

    /** Voiding keeps the check and its number and takes its entry out of the books. */
    public function void(Request $request, int $check): JsonResponse
    {
        Gate::authorize(Permissions::ACCOUNTING_MANAGE);
        $record = LedgerCheck::query()->findOrFail($check);
        abort_if($record->isVoid(), 409, 'This check is already void.');
        $this->guardReconciled($record);
        DB::transaction(function () use ($request, $record): void {
            $record->forceFill(['status' => 'void', 'voided_at' => now(), 'voided_by' => $request->user()->id])->save();
            LedgerPosting::syncCheck($record);
        });

        return response()->json(['data' => $this->present($record->fresh(['bank:id,name,number', 'creator:id,name', 'vendor:id,name']), true)]);
    }

    private function guardReconciled(LedgerCheck $check): void
    {
        $entry = LedgerEntry::query()->where('source_type', 'check')->where('source_id', $check->id)->first();
        abort_if($entry?->isReconciled() ?? false, 409, 'This check cleared in a finished reconciliation. Undo that reconciliation first.');
    }

    /** @return array<string, mixed> */
    private function values(Request $request, ?LedgerCheck $check): array
    {
        $active = Rule::exists('ledger_accounts', 'id')->where('active', true);
        $input = $request->validate([
            'ledger_account_id' => ['required', 'integer', $active->where('type', 'bank')],
            'check_number' => ['nullable', 'integer', 'min:1', 'max:999999999'],
            'check_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1990-01-01', 'before_or_equal:2100-12-31'],
            'payee' => ['required', 'string', 'max:150'],
            'vendor_id' => ['nullable', 'integer', Rule::exists('vendors', 'id')->whereNull('deleted_at')],
            'payee_address' => ['nullable', 'string', 'max:500'],
            'memo' => ['nullable', 'string', 'max:255'],
            'lines' => ['required', 'array', 'min:1', 'max:30'],
            'lines.*.account_id' => ['required', 'integer', Rule::exists('ledger_accounts', 'id')->where('active', true)],
            'lines.*.amount_cents' => ['required', 'integer', 'min:1', 'max:99999999999'],
            'lines.*.description' => ['nullable', 'string', 'max:255'],
        ], [
            'ledger_account_id.exists' => 'Choose an active bank account.',
            'lines.*.account_id.exists' => 'Choose an active account on every line.',
            'lines.min' => 'Say what the check pays for.',
        ]);
        $bank = (int) $input['ledger_account_id'];
        $lines = [];
        foreach ($input['lines'] as $index => $line) {
            if ((int) $line['account_id'] === $bank) {
                throw ValidationException::withMessages(["lines.{$index}.account_id" => 'A check can\'t pay into the account it is drawn on.']);
            }
            $lines[] = ['account_id' => (int) $line['account_id'], 'amount_cents' => (int) $line['amount_cents'], 'description' => filled($line['description'] ?? null) ? trim($line['description']) : null];
        }
        $total = array_sum(array_column($lines, 'amount_cents'));
        if ($total > 99999999999) {
            throw ValidationException::withMessages(['lines' => 'That check is too large.']);
        }

        $number = $input['check_number'] ?? null;
        if ($number === null) {
            $number = $check !== null && $check->ledger_account_id === $bank ? $check->check_number : $this->nextNumber($bank);
        }
        $taken = LedgerCheck::query()->where('ledger_account_id', $bank)->where('check_number', $number)->when($check, fn ($query) => $query->whereKeyNot($check->id))->exists();
        if ($taken) {
            throw ValidationException::withMessages(['check_number' => "Check {$number} is already written from this account."]);
        }

        return [
            'ledger_account_id' => $bank, 'check_number' => (int) $number, 'check_date' => $input['check_date'],
            'payee' => trim($input['payee']), 'vendor_id' => $input['vendor_id'] ?? null,
            'payee_address' => filled($input['payee_address'] ?? null) ? trim($input['payee_address']) : null,
            'memo' => filled($input['memo'] ?? null) ? trim($input['memo']) : null,
            'lines' => $lines, 'amount_cents' => $total,
        ];
    }

    private function nextNumber(int $bank): int
    {
        $last = LedgerCheck::query()->where('ledger_account_id', $bank)->lockForUpdate()->max('check_number');

        return $last === null ? self::FIRST_NUMBER : ((int) $last) + 1;
    }

    /** @return array<string, mixed> bank accounts with their next number, accounts a check can pay for, vendors */
    private function options(): array
    {
        $next = LedgerCheck::query()->groupBy('ledger_account_id')->selectRaw('ledger_account_id, MAX(check_number) as last')->pluck('last', 'ledger_account_id');
        $accounts = LedgerReports::accounts();

        return [
            'banks' => $accounts->where('type', 'bank')->map(fn (LedgerAccount $account): array => [
                'id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'active' => $account->active,
                'next_check_number' => isset($next[$account->id]) ? ((int) $next[$account->id]) + 1 : self::FIRST_NUMBER,
            ])->values()->all(),
            'accounts' => $accounts->map(fn (LedgerAccount $account): array => [
                'id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type, 'group' => AccountTypes::group($account->type), 'active' => $account->active,
            ])->values()->all(),
            'vendors' => Vendor::query()->where('active', true)->orderBy('name')->limit(1000)->get(['id', 'name', 'address'])
                ->map(fn (Vendor $vendor): array => ['id' => $vendor->id, 'name' => $vendor->name, 'address' => $vendor->address])->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function present(LedgerCheck $check, bool $full): array
    {
        $entry = LedgerEntry::query()->where('source_type', 'check')->where('source_id', $check->id)->first();
        $data = [
            'id' => $check->id, 'check_number' => $check->check_number, 'date' => $check->check_date->toDateString(),
            'payee' => $check->payee, 'amount_cents' => $check->amount_cents, 'memo' => $check->memo, 'status' => $check->status,
            'bank' => $check->bank ? ['id' => $check->bank->id, 'name' => $check->bank->name, 'number' => $check->bank->number] : null,
            'entry_id' => $entry?->id,
        ];
        if (! $full) {
            return $data;
        }
        $names = LedgerAccount::query()->whereIn('id', array_column($check->lines, 'account_id'))->get(['id', 'name', 'number'])->keyBy('id');

        return $data + [
            'payee_address' => $check->payee_address,
            'vendor' => $check->vendor ? ['id' => $check->vendor->id, 'name' => $check->vendor->name] : null,
            'amount_words' => CheckWords::of($check->amount_cents),
            'lines' => array_map(fn (array $line): array => $line + ['account' => isset($names[$line['account_id']]) ? ['id' => $names[$line['account_id']]->id, 'name' => $names[$line['account_id']]->name, 'number' => $names[$line['account_id']]->number] : null], $check->lines),
            'reconciled' => $entry?->isReconciled() ?? false,
            'voided_at' => $check->voided_at?->toIso8601String(),
            'created_by' => $check->creator?->name,
        ];
    }
}
