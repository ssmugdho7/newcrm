<?php

namespace App\Http\Resources;

use App\Models\Lead;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Lead */
class LeadResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'status' => $this->status,
            'source' => $this->source,
            'company' => $this->company,
            'title' => $this->title,
            'website' => $this->website,
            'address' => $this->address,
            'city' => $this->city,
            'state' => $this->state,
            'zip' => $this->zip,
            'country' => $this->country,
            'description' => $this->description,
            'value_cents' => $this->value_cents,
            'tags' => $this->tags ?? [],
            'custom_fields' => (object) ($this->custom_fields ?? []),
            'is_public' => (bool) $this->is_public,
            'last_contacted_at' => $this->last_contacted_at?->toISOString(),
            'language' => $this->language,
            'junk' => $this->junk_at !== null,
            'assigned_at' => $this->assigned_at?->toISOString(),
            'created_at' => $this->created_at->toISOString(),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->only(['id', 'name'])),
            // The customer it became.
            'customer' => $this->whenLoaded('customer', fn () => $this->customer?->only(['id', 'name'])),
            'notes_count' => $this->whenCounted('notes'),
            'files_count' => $this->whenCounted('files'),
            'tasks_count' => $this->whenCounted('tasks'),
            'field_values' => $this->when(isset($this->field_values), fn () => $this->field_values),
            'can_update' => $this->whenLoaded('assignees', fn () => $request->user()?->hasPermission(Permissions::LEADS_VIEW_ALL)
                || $this->created_by === $request->user()?->id || $this->assignees->contains('id', $request->user()?->id)),
            'assignees' => $this->whenLoaded('assignees', fn () => $this->assignees
                ->map(fn (User $user) => ['id' => $user->id, 'name' => $user->name])),
        ];
    }
}
