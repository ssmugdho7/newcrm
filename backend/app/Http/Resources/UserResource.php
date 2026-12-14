<?php

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin User */
class UserResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role->value,
            'permissions' => $this->effectivePermissions(),
            'portal_permissions' => $this->effectivePortalPermissions(),
            'email_notifications' => (bool) ($this->email_notifications ?? true),
            'locale' => in_array($this->locale, User::LOCALES, true) ? $this->locale : 'en',
            'two_factor_enabled' => $this->hasTwoFactor(),
        ];
    }
}
