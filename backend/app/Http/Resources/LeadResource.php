<?php

namespace App\Http\Resources;

use App\Models\Lead;
use App\Models\User;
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
            'status' => $this->status->value,
            'source' => $this->source->value,
            'created_at' => $this->created_at->toISOString(),
            'assignees' => $this->whenLoaded('assignees', fn () => $this->assignees
                ->map(fn (User $user) => ['id' => $user->id, 'name' => $user->name])),
        ];
    }
}
