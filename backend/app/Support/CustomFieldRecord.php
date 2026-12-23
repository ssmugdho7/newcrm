<?php

namespace App\Support;

use App\Enums\UserRole;
use App\Http\Controllers\Api\V1\TaskWorkController;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Expense;
use App\Models\Lead;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\SupportTicket;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * The record a custom field value belongs to. Finding it applies the same rule as the record's own
 * page, so someone who can't open the record can't read or change its fields either.
 */
final class CustomFieldRecord
{
    /**
     * @param  bool  $editable  the person may change this record
     * @param  bool  $issued  the customer already has it, so what they see of it is fixed
     */
    private function __construct(public int $id, public bool $editable, public bool $issued = false) {}

    /** A record that doesn't exist yet, so everything can be filled in. */
    public static function unsaved(): self
    {
        return new self(0, true);
    }

    /** @return Collection<int, CustomField> */
    public static function fields(string $type): Collection
    {
        return CustomField::query()->where('record_type', $type)->where('hidden', false)->orderBy('position')->orderBy('id')->get();
    }

    /**
     * Puts each row's values on it as "field_values" and returns the fields, for lists that can show them as
     * columns. Private fields stay out.
     *
     * @param  Collection<int, covariant Model>  $rows
     * @return Collection<int, array{id: int, name: string, type: string}>
     */
    public static function columns(string $type, Collection $rows): Collection
    {
        $fields = self::fields($type)->where('sensitive', false);
        $values = CustomFieldValue::query()->whereIn('custom_field_id', $fields->pluck('id'))->whereIn('record_id', $rows->pluck('id'))->get()->groupBy('record_id');
        $rows->each(fn (Model $row) => $row->setAttribute('field_values', (object) ($values->get($row->getKey())?->pluck('value', 'custom_field_id')->all() ?? [])));

        return $fields->map(fn (CustomField $field): array => ['id' => $field->id, 'name' => $field->name, 'type' => $field->type])->values();
    }

    /** A signed contract or a sent invoice keeps showing the customer what it showed when they got it. */
    public function locks(CustomField $field): bool
    {
        return $this->issued && $field->customer_visible;
    }

    /**
     * Saves only the fields sent, so two people editing different fields don't undo each other.
     *
     * @param  array<int|string, mixed>  $input  field id => value
     */
    public static function save(User $user, string $type, self $record, array $input): void
    {
        DB::transaction(function () use ($user, $type, $record, $input): void {
            $fields = self::fields($type)->keyBy('id');
            $stored = CustomFieldValue::query()->whereIn('custom_field_id', $fields->keys())->where('record_id', $record->id)
                ->lockForUpdate()->get()->keyBy('custom_field_id');
            $errors = [];
            foreach ($input as $key => $given) {
                $field = $fields->get((int) $key);
                if ($field === null) {
                    $errors["values.{$key}"] = 'That field is no longer used. Refresh the page.';

                    continue;
                }
                $current = $stored->get($field->id)?->value;
                [$text, $error] = $field->clean($given, $current);
                if ($error === null && $text !== $current && $record->locks($field)) {
                    $error = "{$field->name} is shown to the customer, and they already have this. It can't change now.";
                }
                if ($error !== null) {
                    $errors["values.{$key}"] = $error;
                } elseif ($text === null) {
                    $stored->get($field->id)?->delete();
                } elseif ($text !== $current) {
                    CustomFieldValue::updateOrCreate(['custom_field_id' => $field->id, 'record_id' => $record->id],
                        ['value' => $text, 'updated_by' => $user->id]);
                }
            }
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }
        }, 3);
    }

    public static function forStaff(User $user, string $type, int $id): self
    {
        abort_unless($user->isStaff(), 403);

        return match ($type) {
            'lead' => self::lead($user, $id),
            'customer' => self::gated('pick-customers', Permissions::CUSTOMERS_MANAGE, fn () => CustomerAccount::findOrFail($id)->id),
            'contact' => self::gated(Permissions::CUSTOMERS_MANAGE, Permissions::CUSTOMERS_MANAGE,
                fn () => User::query()->where('role', UserRole::Customer)->whereNotNull('customer_account_id')->findOrFail($id)->id),
            'staff' => self::gated(Permissions::HR_MANAGE, Permissions::HR_MANAGE,
                fn () => User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->findOrFail($id)->id),
            'project' => new self(Project::query()->forStaff($user)->findOrFail($id)->id, $user->hasPermission(Permissions::PROJECTS_MANAGE)),
            'task' => self::task($user, $id),
            'estimate', 'invoice', 'credit_note' => self::sales(SalesDocument::class, $type, $id),
            'contract', 'proposal' => self::sales(Agreement::class, $type, $id),
            'expense' => self::gated(Permissions::SALES_VIEW, Permissions::SALES_MANAGE, fn () => Expense::findOrFail($id)->id),
            'ticket' => self::ticket($user, $id),
            default => abort(404),
        };
    }

    /** The record id when this customer can open it in the portal; 403 or 404 otherwise. */
    public static function forCustomer(User $user, string $type, int $id): int
    {
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);
        if ($type === 'project') {
            return Project::query()->forCustomer($user)->findOrFail($id)->id;
        }
        $sales = PortalPermissions::DOCUMENT_KINDS[$type] ?? null;
        $right = $sales ?? Agreement::RIGHTS[$type] ?? abort(404);
        abort_unless($user->hasPortalPermission($right), 403);

        return ($sales !== null ? SalesDocument::query()->whereIn('status', ['published', 'void']) : Agreement::query()->forCustomers())
            ->where('kind', $type)->where('customer_account_id', $user->customer_account_id)->findOrFail($id)->id;
    }

    private static function gated(string $see, string $change, callable $id): self
    {
        Gate::authorize($see);

        return new self($id(), Gate::allows($change));
    }

    /** Whoever sees the lead reads them; its team changes them. */
    private static function lead(User $user, int $id): self
    {
        $lead = Lead::query()->visibleTo($user)->findOrFail($id);

        return new self($lead->id, $user->can('update', $lead));
    }

    /** Project tasks need the projects grant; the creator of a standalone task may change it too. */
    private static function task(User $user, int $id): self
    {
        $task = TaskWorkController::visibleTasks($user)->findOrFail($id);

        return new self($task->id, $user->hasPermission(Permissions::PROJECTS_MANAGE) || ($task->project_id === null && $task->created_by === $user->id));
    }

    /** Whoever works on the ticket fills them in. */
    private static function ticket(User $user, int $id): self
    {
        $ticket = SupportTicket::query()->visibleTo($user)->findOrFail($id);

        return new self($ticket->id, $user->can('manage', $ticket));
    }

    /** @param class-string<SalesDocument|Agreement> $class */
    private static function sales(string $class, string $type, int $id): self
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = $class::query()->where('kind', $type)->findOrFail($id);

        // A contract or proposal can be corrected until it is signed, its fields included.
        return new self($record->id, Gate::allows(Permissions::SALES_MANAGE), $record instanceof Agreement ? ! $record->isEditable() : $record->status !== 'draft');
    }
}
