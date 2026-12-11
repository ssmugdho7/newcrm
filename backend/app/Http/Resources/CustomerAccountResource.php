<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CustomerAccountResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'phone' => $this->phone,
            'billing_address' => $this->billing_address,
            'service_address' => $this->service_address,
            'source_lead_id' => $this->source_lead_id,
            'contacts_count' => $this->whenHas('contacts_count'),
            'groups' => $this->whenLoaded('groups', fn () => $this->groups->map(fn ($group) => ['id' => $group->id, 'name' => $group->name])->values()),
            'managers' => $this->whenLoaded('managers', fn () => $this->managers->map(fn ($user) => ['id' => $user->id, 'name' => $user->name])->values()),
        ];
    }
}
