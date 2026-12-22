<?php

namespace App\Models;

use App\Support\HasAssignees;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Str;

/** A public web-to-lead form: anyone with its link can submit a lead. */
#[Fillable(['name', 'source', 'status', 'fields', 'submit_label', 'success_message', 'notify', 'allow_duplicates', 'is_active', 'channel', 'facebook_form_id'])]
class LeadForm extends Model
{
    use HasAssignees;

    /** Optional lead fields a form can ask for. The name field is always asked and required. */
    public const FIELDS = [
        'email' => ['Email', ['email', 'max:255']],
        'phone' => ['Phone', ['string', 'max:50']],
        'company' => ['Company', ['string', 'max:200']],
        'title' => ['Job title', ['string', 'max:100']],
        'website' => ['Website', ['string', 'max:255']],
        'address' => ['Street address', ['string', 'max:1000']],
        'city' => ['City', ['string', 'max:100']],
        'state' => ['State', ['string', 'max:100']],
        'zip' => ['ZIP code', ['string', 'max:20']],
        'country' => ['Country', ['string', 'max:100']],
        'description' => ['Message', ['string', 'max:5000']],
    ];

    public const CHANNELS = ['web', 'facebook'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['fields' => 'array', 'notify' => 'boolean', 'allow_duplicates' => 'boolean', 'is_active' => 'boolean', 'submissions' => 'integer'];
    }

    protected static function booted(): void
    {
        static::creating(function (LeadForm $form): void {
            $form->form_key ??= Str::random(40);
        });
    }

    /** @return BelongsToMany<User, $this> */
    public function assignees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'lead_form_assignees')->orderBy('name');
    }

    /** The public description of the form, as the form page shows it. */
    public function publicShape(): array
    {
        return [
            'name' => $this->name,
            'submit_label' => $this->submit_label,
            'fields' => collect($this->fields)->filter(fn ($field) => isset(self::FIELDS[$field['name'] ?? '']))
                ->map(fn (array $field) => ['name' => $field['name'], 'label' => self::FIELDS[$field['name']][0], 'required' => (bool) ($field['required'] ?? false)])
                ->values()->all(),
        ];
    }
}
