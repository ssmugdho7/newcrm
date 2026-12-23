<?php

namespace App\Http\Resources;

use App\Models\CustomerAccount;
use App\Support\Permissions;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin CustomerAccount */
class CustomerAccountResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $manages = (bool) $request->user()?->hasPermission(Permissions::CUSTOMERS_MANAGE);

        return [
            'id' => $this->id,
            'name' => $this->name,
            'phone' => $this->phone,
            'billing_address' => $this->billing_address,
            'service_address' => $this->service_address,
            'website' => $this->website,
            'kind' => $this->kind,
            'active' => $this->disabled_at === null,
            'source_lead_id' => $this->source_lead_id,
            'created_at' => $this->created_at?->toISOString(),
            'contacts_count' => $this->whenHas('contacts_count'),
            // Contact details are for people who manage customers. Others only pick an account.
            'primary_contact' => $this->when($manages && $this->relationLoaded('contacts'), fn (): ?array => ($person = $this->primaryContact())
                ? ['id' => $person->id, 'name' => $person->name, 'email' => $person->email, 'phone' => $person->contact_phone] : null),
            'billed_cents' => $this->whenHas('billed_cents', fn ($cents): int => (int) $cents),
            'balance_cents' => $this->whenHas('balance_cents', fn ($cents): int => (int) $cents),
            'tags' => $this->whenHas('tag_names'),
            'fields' => $this->whenHas('field_values'),
            'groups' => $this->whenLoaded('groups', fn () => $this->groups->map(fn ($group) => ['id' => $group->id, 'name' => $group->name])->values()),
            'managers' => $this->whenLoaded('managers', fn () => $this->managers->map(fn ($user) => ['id' => $user->id, 'name' => $user->name])->values()),
        ];
    }
}
