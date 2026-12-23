<?php

namespace App\Support;

use App\Http\Controllers\Api\V1\TaskWorkController;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\Lead;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;

/**
 * A CRM record that reminders and call logs can be attached to. Resolving a
 * subject also checks that the user may see it, so a guessed id returns 404.
 */
final class RecordSubject
{
    public const TYPES = ['lead', 'customer', 'project', 'task', 'agreement', 'sales_document', 'expense', 'ticket'];

    public function __construct(public string $type, public Model $record) {}

    public static function resolve(User $user, string $type, int $id): self
    {
        abort_unless($user->isStaff(), 403);
        $record = match ($type) {
            'lead' => Lead::query()->visibleTo($user)->findOrFail($id),
            'customer' => Gate::forUser($user)->allows('pick-customers') ? CustomerAccount::findOrFail($id) : abort(404),
            'project' => Project::query()->forStaff($user)->findOrFail($id),
            'task' => TaskWorkController::visibleTasks($user)->findOrFail($id),
            'agreement' => Gate::forUser($user)->allows(Permissions::SALES_VIEW) ? Agreement::query()->findOrFail($id) : abort(404),
            'sales_document' => Gate::forUser($user)->allows(Permissions::SALES_VIEW) ? SalesDocument::query()->findOrFail($id) : abort(404),
            'expense' => Gate::forUser($user)->allows(Permissions::SALES_VIEW) ? Expense::query()->findOrFail($id) : abort(404),
            'ticket' => SupportTicket::query()->visibleTo($user)->findOrFail($id),
            default => abort(404),
        };

        return new self($type, $record);
    }

    public function label(): string
    {
        return (string) $this->record->getAttribute(self::nameColumn($this->type));
    }

    public function url(): string
    {
        return self::urlFor($this->type, $this->record->getKey());
    }

    public static function urlFor(string $type, int $id): string
    {
        return '/admin/'.['lead' => 'leads', 'customer' => 'customers', 'project' => 'projects', 'task' => 'tasks', 'agreement' => 'agreements', 'sales_document' => 'sales', 'expense' => 'expenses', 'ticket' => 'support'][$type]."/{$id}";
    }

    private static function nameColumn(string $type): string
    {
        return match ($type) {
            'agreement', 'sales_document', 'expense' => 'title',
            'ticket' => 'subject',
            default => 'name',
        };
    }

    /**
     * Names for many subjects at once, including trashed records.
     *
     * @param  Collection<int, Model>  $rows  rows with subject_type and subject_id
     * @return array<string, string> keyed "type:id"
     */
    public static function labels(Collection $rows): array
    {
        $models = ['lead' => Lead::class, 'customer' => CustomerAccount::class, 'project' => Project::class, 'task' => Task::class, 'agreement' => Agreement::class, 'sales_document' => SalesDocument::class, 'expense' => Expense::class, 'ticket' => SupportTicket::class];
        $labels = [];
        foreach ($rows->groupBy('subject_type') as $type => $group) {
            $class = $models[$type] ?? null;
            if ($class === null) {
                continue;
            }
            $query = $class::query();
            if (method_exists($class, 'bootSoftDeletes')) {
                $query->withTrashed();
            }
            foreach ($query->whereKey($group->pluck('subject_id')->unique()->all())->pluck(self::nameColumn($type), 'id') as $id => $name) {
                $labels["{$type}:{$id}"] = $name;
            }
        }

        return $labels;
    }
}
