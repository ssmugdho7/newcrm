<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** An extra field on one kind of record, such as "APN" on projects. */
class CustomField extends Model
{
    /** Record type => label. What somebody answered on a web form stays on the lead itself, in leads.custom_fields. */
    public const RECORDS = [
        'lead' => 'Leads', 'customer' => 'Customers', 'contact' => 'Contacts', 'project' => 'Projects', 'task' => 'Tasks',
        'estimate' => 'Estimates', 'invoice' => 'Invoices', 'credit_note' => 'Credit notes',
        'contract' => 'Contracts', 'proposal' => 'Proposals', 'expense' => 'Expenses', 'ticket' => 'Support tickets', 'staff' => 'Staff',
    ];

    /** Record types with a portal page of their own, so a field on them may be shown to customers. */
    public const PORTAL_RECORDS = ['project', 'estimate', 'invoice', 'credit_note', 'contract', 'proposal'];

    public const TYPES = ['text', 'textarea', 'number', 'date', 'select', 'multiselect', 'link'];

    public const CHOICES = ['select', 'multiselect'];

    protected $fillable = ['record_type', 'name', 'type', 'options', 'position', 'customer_visible', 'sensitive', 'hidden'];

    protected function casts(): array
    {
        return ['options' => 'array', 'position' => 'integer', 'customer_visible' => 'boolean', 'sensitive' => 'boolean', 'hidden' => 'boolean'];
    }

    public function values(): HasMany
    {
        return $this->hasMany(CustomFieldValue::class);
    }

    /**
     * Checks what someone typed and returns the text to store, or null to clear the field. A value
     * that hasn't changed always passes, so an old choice that left the list is not lost on save.
     *
     * @return array{0: ?string, 1: ?string} the stored text and an error message
     */
    public function clean(mixed $input, ?string $current): array
    {
        if ($this->type === 'multiselect') {
            if ($input !== null && ! is_array($input)) {
                return [null, "Choose from the list for {$this->name}."];
            }
            $allowed = [...($this->options ?? []), ...($current === null ? [] : explode("\n", $current))];
            $picked = array_values(array_unique(array_filter($input ?? [], fn ($choice) => $choice !== '' && $choice !== null)));
            foreach ($picked as $choice) {
                if (! is_string($choice) || ! in_array($choice, $allowed, true)) {
                    return [null, "Choose from the list for {$this->name}."];
                }
            }

            return [$picked === [] ? null : implode("\n", $picked), null];
        }
        if ($input !== null && ! is_scalar($input)) {
            return [null, "Enter text for {$this->name}."];
        }
        $text = trim(str_replace("\r\n", "\n", (string) $input));
        if ($text === '' || $text === $current) {
            return [$text === '' ? null : $text, null];
        }
        $error = match ($this->type) {
            'number' => preg_match('/^-?\d{1,15}(\.\d{1,6})?$/', $text) === 1 ? null : "Enter a number for {$this->name}.",
            'date' => ($day = \DateTimeImmutable::createFromFormat('!Y-m-d', $text)) && $day->format('Y-m-d') === $text ? null : "Enter a date for {$this->name}.",
            'select' => in_array($text, $this->options ?? [], true) ? null : "Choose from the list for {$this->name}.",
            'textarea' => mb_strlen($text) <= 20000 ? null : "{$this->name} is longer than 20,000 characters.",
            default => mb_strlen($text) <= 2000 ? null : "{$this->name} is longer than 2,000 characters.",
        };

        return [$text, $error];
    }
}
