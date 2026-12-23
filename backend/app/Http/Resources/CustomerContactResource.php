<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CustomerContactResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->contact_phone,
            'title' => $this->contact_title,
            'portal_enabled' => $this->portal_access_disabled_at === null,
            'portal_permissions' => $this->effectivePortalPermissions(),
            'locale' => $this->locale ?? 'en',
            'last_login_at' => $this->last_login_at?->toISOString(),
            'primary' => $this->whenHas('first_contact_id', fn ($first): bool => (int) ($this->chosen_contact_id ?? $first) === $this->id),
            'customer' => $this->whenLoaded('customerAccount', fn (): array => ['id' => $this->customerAccount->id, 'name' => $this->customerAccount->name, 'active' => $this->customerAccount->disabled_at === null]),
        ];
    }
}
