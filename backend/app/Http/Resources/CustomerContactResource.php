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
        ];
    }
}
