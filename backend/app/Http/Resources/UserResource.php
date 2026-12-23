<?php

namespace App\Http\Resources;

use App\Http\Middleware\EnsureAccountActive;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Phone\Twilio;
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
            // An administrator looking at the portal as this contact.
            'portal_visit' => $this->when(EnsureAccountActive::isVisit($request), true),
            // Staff who may call and can do it from the browser get the floating phone on every page.
            'browser_phone' => $this->when($this->isStaff(), fn (): bool => $this->hasPermission(Permissions::PHONE_USE) && Twilio::browserEnabled()),
        ];
    }
}
