<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\CustomerAccountResource;
use App\Models\Agreement;
use App\Models\Appointment;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\Expense;
use App\Models\Project;
use App\Models\RecordNote;
use App\Models\RecordTag;
use App\Models\Reminder;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\CustomerList;
use App\Support\CustomFieldRecord;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * The Customers page and one customer's page around the account itself, as in the legacy CRM: counters, the CSV
 * file, changing many at once, turning an account on or off, deleting an empty one, and what is on each tab.
 */
class CustomerWorkspaceController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    /** Records that must keep their customer. One that has any of them can be made inactive, not deleted. */
    private const RECORDS = ['projects', 'sales_documents', 'agreements', 'support_tickets', 'customer_files', 'appointments', 'expenses', 'store_orders', 'tasks', 'solar_analyses', 'ledger_entries'];

    public function summary(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $money = $request->user()->hasPermission(Permissions::SALES_VIEW);
        $states = [];
        foreach (CustomerList::STATES as $state) {
            if ($money || ! in_array($state, ['past_due', 'vip'], true)) {
                $query = CustomerAccount::query();
                CustomerList::state($query, $state);
                $states[$state] = $query->count();
            }
        }
        $contacts = User::query()->where('role', UserRole::Customer)->whereNotNull('customer_account_id')->whereNull('disabled_at');
        $invoices = SalesDocument::query()->where('kind', 'invoice')->where('status', 'published');

        return response()->json(['data' => [
            'total' => CustomerAccount::query()->count(),
            'states' => $states,
            'contacts' => (clone $contacts)->count(),
            'contacts_with_portal' => (clone $contacts)->whereNull('portal_access_disabled_at')->count(),
            'signed_in_today' => (clone $contacts)->where('last_login_at', '>=', BusinessDay::startOf(BusinessDay::date()))->count(),
            'active_projects' => Project::query()->forStaff($request->user())->whereNotIn('status', Project::CLOSED)->count(),
            'money' => $money ? [
                'billed_cents' => (int) (clone $invoices)->sum('total_cents'),
                'balance_cents' => (int) SalesDocument::query()->receivable()->sum(DB::raw('total_cents - paid_cents')),
            ] : null,
        ]]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $input = $request->validate(CustomerList::rules() + ['ids' => ['sometimes', 'array', 'list', 'max:500'], 'ids.*' => ['integer']]);
        $query = CustomerManagementController::filtered($request->user(), $input)->with(['groups:id,name', 'managers:id,name', 'contacts']);
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        CustomerList::sort($query, $input);
        $rows = $query->limit(self::EXPORT_LIMIT)->get();
        $fields = CustomFieldRecord::columns('customer', $rows);
        $tags = RecordTag::namesFor('customer', $rows->pluck('id')->all());
        $money = $request->user()->hasPermission(Permissions::SALES_VIEW);
        $dollars = fn (int|string $cents): string => number_format((int) $cents / 100, 2, '.', '');
        $lines = [['#', 'Customer', 'Primary contact', 'Primary email', 'Phone', 'Active', 'Home or business', 'Groups', 'Tags', 'Account managers', 'Billing address', 'Service address', 'Website', 'Date created',
            ...($money ? ['Billed', 'Balance due'] : []), ...$fields->pluck('name')]];
        foreach ($rows as $row) {
            $person = $row->primaryContact();
            $values = (array) $row->field_values;
            $lines[] = [$row->id, $row->name, $person?->name, $person?->email, $row->phone ?: $person?->contact_phone, $row->disabled_at === null ? 'Yes' : 'No', $row->kind,
                $row->groups->pluck('name')->implode(', '), implode(', ', $tags[$row->id] ?? []), $row->managers->pluck('name')->implode(', '), $row->billing_address, $row->service_address, $row->website,
                $row->created_at?->setTimezone(BusinessDay::ZONE)->toDateString(),
                ...($money ? [$dollars($row->billed_cents), $dollars($row->balance_cents)] : []), ...$fields->map(fn (array $field) => $values[$field['id']] ?? null)];
        }

        return CsvFile::download('customers', $lines);
    }

    /** Turns an account on or off. Its contacts can't sign in to the portal while it is off. */
    public function active(Request $request, int $customer): CustomerAccountResource
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $input = $request->validate(['active' => ['required', 'boolean']]);
        $account = CustomerAccount::query()->findOrFail($customer);
        $account->setActive((bool) $input['active']);

        return new CustomerAccountResource($account);
    }

    public function destroy(Request $request, int $customer): Response
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $request->validate(['confirmation' => ['required', Rule::in(['DELETE'])]]);
        abort_unless($this->delete(CustomerAccount::query()->findOrFail($customer)), 409, 'This customer has projects, documents or other records, so it can’t be deleted. Make it inactive instead.');

        return response()->noContent();
    }

    /** Changes many customers at once. Those that can't be deleted are left as they are and counted. */
    public function bulk(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $input = $request->validate([
            'ids' => ['required', 'array', 'list', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
            'action' => ['required', Rule::in(['activate', 'deactivate', 'groups', 'delete'])],
            // The groups the chosen customers are in from now on. An empty list takes them out of every group.
            'group_ids' => ['present_if:action,groups', 'array', 'list', 'max:50'],
            'group_ids.*' => ['integer', 'distinct', 'exists:customer_groups,id'],
            'confirmation' => ['required_if:action,delete', Rule::in(['DELETE'])],
        ]);
        $accounts = CustomerAccount::query()->whereKey($input['ids'])->orderBy('id')->get();
        $changed = $accounts->filter(function (CustomerAccount $account) use ($input): bool {
            match ($input['action']) {
                'activate', 'deactivate' => $account->setActive($input['action'] === 'activate'),
                'groups' => $account->groups()->sync($input['group_ids']),
                'delete' => null,
            };

            return $input['action'] !== 'delete' || $this->delete($account);
        })->count();

        return response()->json(['data' => ['changed' => $changed, 'kept' => $accounts->count() - $changed]]);
    }

    /** What the customer's page shows on top, and how many records each of its tabs holds. */
    public function overview(Request $request, int $customer): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $user = $request->user();
        $id = CustomerAccount::query()->findOrFail($customer)->id;
        $of = fn (Builder $query): int => $query->where('customer_account_id', $id)->count();
        $projects = Project::query()->forStaff($user);
        $counts = [
            'contacts' => User::query()->where('role', UserRole::Customer)->where('customer_account_id', $id)->whereNull('disabled_at')->count(),
            'projects' => $of(clone $projects),
            'tasks' => Task::query()->visibleToStaff($user)->forCustomer($id)->count(),
            'tickets' => $of(SupportTicket::query()->visibleTo($user)),
            'appointments' => $of(Appointment::query()->visibleTo($user)),
            'notes' => RecordNote::query()->readableBy($user)->where('subject_type', 'customer')->where('subject_id', $id)->count(),
            'reminders' => Reminder::query()->where('subject_type', 'customer')->where('subject_id', $id)->whereNull('done_at')
                ->where(fn (Builder $mine) => $mine->where('user_id', $user->id)->orWhere('created_by', $user->id))->count(),
        ];
        if ($user->hasPermission(Permissions::FILES_MANAGE)) {
            $counts['files'] = $of(CustomerFile::query()->visibleTo($user));
        }
        $money = null;
        if ($user->hasPermission(Permissions::SALES_VIEW)) {
            $invoices = SalesDocument::query()->where('customer_account_id', $id)->where('kind', 'invoice')->where('status', 'published');
            $counts += [
                ...collect(['invoice' => 'invoices', 'estimate' => 'estimates', 'credit_note' => 'credit_notes'])->mapWithKeys(fn (string $tab, string $kind): array => [$tab => $of(SalesDocument::query()->where('kind', $kind))]),
                ...collect(['proposal' => 'proposals', 'contract' => 'contracts'])->mapWithKeys(fn (string $tab, string $kind): array => [$tab => $of(Agreement::query()->where('kind', $kind))]),
                'payments' => SalesPayment::query()->whereHas('document', fn (Builder $invoice) => $invoice->where('customer_account_id', $id))->count(),
                'expenses' => $of(Expense::query()),
            ];
            $money = [
                'billed_cents' => (int) (clone $invoices)->sum('total_cents'),
                'paid_cents' => (int) (clone $invoices)->sum('paid_cents'),
                'balance_cents' => (int) (clone $invoices)->receivable()->sum(DB::raw('total_cents - paid_cents')),
            ];
        }

        return response()->json(['data' => ['counts' => $counts, 'money' => $money, 'active_projects' => $projects->where('customer_account_id', $id)->whereNotIn('status', Project::CLOSED)->count()]]);
    }

    private function delete(CustomerAccount $account): bool
    {
        return DB::transaction(function () use ($account): bool {
            CustomerAccount::query()->lockForUpdate()->findOrFail($account->id);
            // Counted in the tables themselves: a record in Trash, or one this person can't see, counts too.
            foreach (self::RECORDS as $table) {
                if (DB::table($table)->where('customer_account_id', $account->id)->exists()) {
                    return false;
                }
            }
            foreach ([['record_notes', 'subject'], ['reminders', 'subject'], ['record_tags', 'record'], ['record_activities', 'record']] as [$table, $name]) {
                DB::table($table)->where("{$name}_type", 'customer')->where("{$name}_id", $account->id)->delete();
            }
            $people = User::query()->where('customer_account_id', $account->id)->get();
            foreach (['customer' => [$account->id], 'contact' => $people->pluck('id')->all()] as $type => $ids) {
                DB::table('custom_field_values')->whereIn('custom_field_id', DB::table('custom_fields')->where('record_type', $type)->select('id'))->whereIn('record_id', $ids)->delete();
            }
            $people->each(function (User $person): void {
                $person->tokens()->delete();
                $person->delete();
            });
            $account->delete();

            return true;
        });
    }
}
