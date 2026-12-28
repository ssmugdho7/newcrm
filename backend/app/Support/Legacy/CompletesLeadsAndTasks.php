<?php

namespace App\Support\Legacy;

use App\Models\ChecklistTemplate;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Lead;
use App\Models\LeadNote;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** The leads and tasks part of crm:complete-legacy-records. Everything only fills in what is empty here. */
trait CompletesLeadsAndTasks
{
    /** Legacy field type => type here. Anything else becomes a line of text. */
    private const LEAD_FIELD_TYPES = ['textarea' => 'textarea', 'number' => 'number', 'date_picker' => 'date', 'select' => 'select', 'multiselect' => 'multiselect', 'checkbox' => 'multiselect', 'link' => 'link'];

    /** When each lead was assigned, and which notes were contacts. */
    private function leads(): void
    {
        $this->done += ['Leads with the day they were assigned' => 0, 'Lead notes that were contacts' => 0];
        $leads = $this->targets('leads');
        foreach ($this->rows('leads', 'id') as $row) {
            // The legacy column holds a day without a time.
            $assigned = (string) ($row->dateassigned ?? '');
            if ($at = $this->moment(strlen($assigned) === 10 ? "{$assigned} 09:00:00" : $assigned)) {
                $this->done['Leads with the day they were assigned'] += Lead::query()->whereKey($leads[$row->id] ?? 0)->whereNull('assigned_at')->toBase()->update(['assigned_at' => $at]);
            }
        }
        if (! $this->has('notes')) {
            return;
        }
        $notes = $this->targets('notes', 'record_notes');
        foreach ($this->legacy->table($this->option('prefix').'notes')->where('rel_type', 'lead')->whereNotNull('date_contacted')->get() as $row) {
            if ($at = $this->moment($row->date_contacted)) {
                $this->done['Lead notes that were contacts'] += LeadNote::query()->whereKey($notes[$row->id] ?? 0)->whereNull('contacted_at')->toBase()->update(['contacted_at' => $at]);
            }
        }
    }

    /** The import kept a lead's own fields as names and values on the lead. Here they become real fields, that can be edited and shown on the list. */
    private function leadFields(): void
    {
        $this->done += ['Lead fields' => 0, 'Lead field values' => 0];
        if (! $this->has('customfields')) {
            return;
        }
        $leads = Lead::withTrashed()->whereKey($this->targets('leads')->values())->whereNotNull('custom_fields')->get();
        foreach ($this->legacy->table($this->option('prefix').'customfields')->where('fieldto', 'leads')->orderBy('field_order')->orderBy('id')->get() as $row) {
            $label = Str::limit((string) $row->name, 80, '');
            $filled = $leads->filter(fn (Lead $lead): bool => isset($lead->custom_fields[$label]));
            if ($filled->isEmpty()) {
                continue;
            }
            $kind = self::LEAD_FIELD_TYPES[$row->type ?? ''] ?? 'text';
            $list = in_array($kind, CustomField::CHOICES, true) ? collect(preg_split('/,(?![^()]*\))(?!(?<=\d,)\d{3}(?!\d))/', (string) ($row->options ?? '')) ?: [])->map(Str::squish(...))->filter()->unique()->values()->all() : null;
            $field = CustomField::query()->firstOrCreate(['record_type' => 'lead', 'name' => $label], [
                'type' => $kind, 'options' => $list, 'position' => (int) CustomField::query()->where('record_type', 'lead')->max('position') + 1,
                'customer_visible' => false, 'sensitive' => preg_match('/\bbank|card\s*holder|expiration\s*\(|routing|social\s+security|\bssn\b|password/i', $label) === 1, 'hidden' => (int) ($row->active ?? 1) !== 1,
            ]);
            $this->done['Lead fields'] += $field->wasRecentlyCreated ? 1 : 0;
            foreach ($filled as $lead) {
                $text = trim((string) $lead->custom_fields[$label]);
                $text = $field->type === 'multiselect' ? implode("\n", array_filter(array_map(trim(...), preg_split('/\n|,\s/', $text) ?: []))) : $text;
                if ($text !== '') {
                    CustomFieldValue::query()->firstOrCreate(['custom_field_id' => $field->id, 'record_id' => $lead->id], ['value' => $text]);
                }
                $lead->timestamps = false;
                $lead->custom_fields = array_diff_key($lead->custom_fields, [$label => true]) ?: null;
                $lead->saveQuietly();
                $this->done['Lead field values']++;
            }
        }
    }

    /** When a task was finished, and the invoice, contract, ticket or other record it is about. */
    private function taskLinks(): void
    {
        $this->done += ['Tasks with the day they were finished' => 0, 'Tasks tied to their record' => 0];
        $tasks = $this->targets('tasks');
        $links = ['invoice' => ['invoices', 'sales_document_id', 'sales_documents'], 'estimate' => ['estimates', 'sales_document_id', 'sales_documents'], 'contract' => ['contracts', 'agreement_id', 'agreements'],
            'proposal' => ['proposals', 'agreement_id', 'agreements'], 'ticket' => ['tickets', 'support_ticket_id', 'support_tickets'], 'expense' => ['expenses', 'expense_id', 'expenses']];
        $records = collect($links)->map(fn (array $link): Collection => $this->targets($link[0]));
        foreach ($this->rows('tasks', 'id') as $row) {
            $task = Task::query()->find($tasks[$row->id] ?? 0);
            if ($task === null) {
                continue;
            }
            $task->timestamps = false;
            if ($task->status === 'completed' && $task->completed_at === null && ($at = $this->moment($row->datefinished ?? null))) {
                $task->completed_at = $at;
                $this->done['Tasks with the day they were finished']++;
            }
            $kind = (string) ($row->rel_type ?? '');
            $line = "From the legacy CRM: this task was about {$kind} #".($row->rel_id ?? '').'.';
            // The line the import wrote says that nothing was tied since. It goes once the record itself is there.
            if (isset($links[$kind]) && str_contains((string) $task->description, $line)) {
                [, $column, $table] = $links[$kind];
                $record = $records[$kind][$row->rel_id] ?? null;
                if ($record !== null && $task->{$column} === null && DB::table($table)->where('id', $record)->exists()) {
                    $task->forceFill([$column => $record, 'description' => trim(str_replace($line, '', $task->description)) ?: null]);
                    $this->done['Tasks tied to their record']++;
                }
            }
            $task->saveQuietly();
        }
    }

    private function checklists(): void
    {
        $this->done += ['Checklist items with their person' => 0, 'Saved checklist items' => 0];
        if ($this->has('task_checklist_items')) {
            [$items, $staff] = [$this->targets('task_checklist_items'), $this->targets('staff')];
            foreach ($this->legacy->table($this->option('prefix').'task_checklist_items')->where('assigned', '>', 0)->get() as $row) {
                $person = User::query()->whereKey($staff[$row->assigned] ?? 0)->value('id');
                if ($person !== null) {
                    $this->done['Checklist items with their person'] += TaskChecklistItem::query()->whereKey($items[$row->id] ?? 0)->whereNull('assigned_to')->toBase()->update(['assigned_to' => $person]);
                }
            }
        }
        foreach ($this->has('tasks_checklist_templates') ? $this->rows('tasks_checklist_templates', 'id') : [] as $row) {
            $body = Str::limit(Str::squish((string) $row->description), 200, '');
            if ($body !== '' && ! ChecklistTemplate::query()->where('body', $body)->exists()) {
                ChecklistTemplate::query()->create(['body' => $body]);
                $this->done['Saved checklist items']++;
            }
        }
    }

    /** Task files say which task they are from again. With --uploads, files of leads and to-dos the import had no place for come along. */
    private function workFiles(): void
    {
        $this->done += ['Files tied to their task' => 0, 'Files of leads and tasks brought over' => 0, 'Files not found in the uploads copy' => 0];
        if (! $this->has('files')) {
            return;
        }
        $files = $this->targets('files');
        $owners = ['task' => $this->targets('tasks'), 'lead' => $this->targets('leads')];
        $staff = $this->targets('staff');
        foreach ($this->legacy->table($this->option('prefix').'files')->whereIn('rel_type', ['task', 'lead'])->orderBy('id')->get() as $row) {
            $owner = $owners[$row->rel_type][$row->rel_id] ?? null;
            $record = $row->rel_type === 'task' ? Task::withTrashed()->find($owner ?? 0) : Lead::withTrashed()->find($owner ?? 0);
            if ($record === null) {
                continue;
            }
            $column = CustomerFile::RECORD_COLUMNS[$row->rel_type];
            if (isset($files[$row->id])) {
                $this->done['Files tied to their task'] += CustomerFile::withTrashed()->whereKey($files[$row->id])->whereNull($column)->toBase()->update([$column => $record->id]);

                continue;
            }
            if ($this->option('uploads') === null) {
                continue;
            }
            $name = basename((string) $row->file_name);
            $path = rtrim((string) $this->option('uploads'), '/')."/{$row->rel_type}s/".(int) $row->rel_id.'/'.$name;
            if ($name === '' || ! is_file($path)) {
                $this->done['Files not found in the uploads copy']++;

                continue;
            }
            $file = new CustomerFile(['name' => Str::limit(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $name) ?? 'Document', 180, ''), 'blob_id' => (string) Str::uuid(), 'size' => (int) filesize($path),
                'uploaded_by' => $staff[$row->staffid ?? 0] ?? User::query()->where('role', 'admin')->orderBy('id')->value('id'), 'customer_visible' => false, 'customer_upload' => false]);
            $file->timestamps = false;
            $at = $this->moment($row->dateadded ?? null) ?? now();
            $file->forceFill([$column => $record->id, 'project_id' => $record instanceof Task ? $record->project_id : null, 'created_at' => $at, 'updated_at' => $at])->save();
            if (! $this->option('dry-run')) {
                $stream = fopen($path, 'rb');
                Storage::disk('local')->writeStream($file->storagePath(), $stream);
                is_resource($stream) && fclose($stream);
            }
            DB::table('legacy_records')->insert(['source' => 'files', 'source_id' => $row->id, 'target' => 'customer_files', 'target_id' => $file->id, 'created_at' => now(), 'updated_at' => now()]);
            $this->done['Files of leads and tasks brought over']++;
        }
    }

    private function has(string $table): bool
    {
        return $this->legacy->getSchemaBuilder()->hasTable($this->option('prefix').$table);
    }

    /** A legacy time, which is New York time, or null for the zero dates it uses. */
    private function moment(mixed $value): ?CarbonImmutable
    {
        return preg_match('/^20[0-3]\d-\d\d-\d\d \d\d:\d\d:\d\d$/', (string) $value) === 1 ? CarbonImmutable::parse((string) $value, self::TIMEZONE)->utc() : null;
    }
}
