<?php

namespace App\Http\Resources;

use App\Enums\UserRole;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AgreementResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $detail = $request->routeIs('agreements.show', 'agreements.update', 'agreements.store', 'agreements.transition', 'agreements.clear-signature', 'portal.agreements.*', 'public.agreements.*');
        $public = $request->routeIs('public.agreements.*');
        $staff = ! $public && $request->user()?->role !== UserRole::Customer;

        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'number' => $this->number(),
            'status' => $this->status,
            'title' => $this->title,
            'content' => $this->when($detail, fn () => $this->content),
            'content_format' => $this->content_format ?? 'text',
            'value_cents' => $this->value_cents,
            'starts_on' => $this->starts_on?->toDateString(),
            'ends_on' => $this->ends_on?->toDateString(),
            'valid_until' => $this->valid_until?->toDateString(),
            'expired' => $this->status === 'sent' && $this->isExpired(),
            'can_answer' => $this->awaitsAnswer(),
            'sent_at' => $this->sent_at?->toISOString(),
            'accepted_at' => $this->accepted_at?->toISOString(),
            'declined_at' => $this->declined_at?->toISOString(),
            'signer_name' => $this->when($detail, fn () => $this->signer_name),
            'signature' => $this->when($detail && $this->status === 'accepted', fn () => $this->signature),
            'customer' => $this->whenLoaded('customerAccount', fn () => $this->customerAccount ? ['id' => $this->customerAccount->id, 'name' => $this->customerAccount->name] : null),
            'lead' => $this->when($staff, fn () => $this->lead ? ['id' => $this->lead->id, 'name' => $this->lead->name] : null),
            'revision' => $this->when($staff, fn () => $this->revision),
            'created_by' => $this->when($staff && $detail, fn () => $this->creator?->name),
            'signer_email' => $this->when($staff && $detail, fn () => $this->signer_email),
            'signer_ip' => $this->when($staff && $detail, fn () => $this->signer_ip),
            'voided_at' => $this->when($staff, fn () => $this->voided_at?->toISOString()),
            'last_emailed_at' => $this->when($staff, fn () => $this->last_emailed_at?->toISOString()),
            'public_path' => $this->when($staff && $this->status !== 'draft', fn () => $this->publicPath()),
        ];
    }
}
