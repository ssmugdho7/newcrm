<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SalesDocumentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->number(),
            'kind' => $this->kind,
            'status' => $this->status,
            'title' => $this->title,
            'notes' => $this->when($request->routeIs('sales.show', 'portal.documents.show'), fn () => $this->notes),
            'items' => $this->when($request->routeIs('sales.show', 'portal.documents.show'), fn () => $this->items),
            'total_cents' => $this->total_cents,
            'revision' => $this->revision,
            'customer' => $this->whenLoaded('customerAccount', fn () => [
                'id' => $this->customerAccount->id,
                'name' => $this->customerAccount->name,
            ]),
            'published_at' => $this->published_at?->toISOString(),
            'voided_at' => $this->voided_at?->toISOString(),
        ];
    }
}
