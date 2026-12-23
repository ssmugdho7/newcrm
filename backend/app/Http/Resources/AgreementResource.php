<?php

namespace App\Http\Resources;

use App\Enums\UserRole;
use App\Support\AgreementMerge;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AgreementResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $detail = $request->routeIs('agreements.show', 'agreements.update', 'agreements.store', 'agreements.transition', 'agreements.clear-signature', 'agreements.preview', 'portal.agreements.*', 'public.agreements.*');
        $public = $request->routeIs('public.agreements.*');
        $staff = ! $public && $request->user()?->role !== UserRole::Customer;

        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'number' => $this->number(),
            'status' => $this->status,
            'title' => $this->title,
            'content' => $this->when($detail, fn () => $this->content),
            // Staff edit the text as written, with its fields, while the customer already reads the filled-in one.
            'source' => $this->when($staff && $detail, fn () => $this->sourceContent()),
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
            'version' => $this->when($detail, fn () => $this->version()),
            'type' => $this->when($staff && $this->relationLoaded('contractType'), fn () => $this->contractType ? ['id' => $this->contractType->id, 'name' => $this->contractType->name] : null),
            'project' => $this->when($staff && $this->relationLoaded('project'), fn () => $this->project ? ['id' => $this->project->id, 'name' => $this->project->name] : null),
            'description' => $this->when($staff && $detail, fn () => $this->description),
            'hidden_from_customer' => $this->when($staff, fn () => (bool) $this->hidden_from_customer),
            'restricted' => $this->when($staff, fn () => (bool) $this->restricted),
            'assignees' => $this->when($staff && $this->relationLoaded('assignees'), fn () => $this->assignees->map(fn ($person): array => ['id' => $person->id, 'name' => $person->name])->values()),
            // What the customer reads with the text: attachments shared with them that say what they are.
            'exhibits' => $this->when($detail && $this->relationLoaded('exhibits'), fn () => $this->exhibits->map(fn ($file): array => [
                'id' => $file->id, 'name' => $file->name, 'label' => $file->label, 'size' => $file->size, 'link_url' => $file->link_url,
            ])->values()),
            'marked_signed_at' => $this->when($staff, fn () => $this->marked_signed_at?->toISOString()),
            'marked_signed_by' => $this->when($staff && $detail && $this->relationLoaded('markedSignedBy'), fn () => $this->markedSignedBy?->name),
            // Proposals: the lines, what they come to, and whether they go under the text or the text shows them itself.
            'items' => $this->when($detail, fn () => $this->items),
            'items_below' => $this->when($detail, fn () => $this->showsItemsBelow()),
            'subtotal_cents' => $this->when($detail, fn () => (int) $this->subtotal_cents),
            'discount_cents' => $this->when($detail, fn () => (int) $this->discount_cents),
            'discount_percent_bp' => $this->when($detail, fn () => $this->discount_percent_bp),
            'tax_basis_points' => $this->when($detail, fn () => (int) $this->tax_basis_points),
            'tax_cents' => $this->when($detail, fn () => (int) $this->tax_cents),
            'taxes' => $this->when($detail, fn () => $this->taxBreakdown()),
            'adjustment_cents' => $this->when($detail, fn () => (int) $this->adjustment_cents),
            'proposal_date' => $this->proposal_date?->toDateString(),
            'to' => $this->when($detail && $this->kind === 'proposal', fn () => ['name' => $this->to_name, 'email' => $this->to_email, 'phone' => $this->to_phone, 'address' => $this->to_address]),
            'to_name' => $this->when($staff, fn () => $this->to_name),
            'allow_comments' => $this->when($detail, fn () => (bool) $this->allow_comments),
            'stage' => $this->when($staff, fn () => $this->stage),
            'assigned_to' => $this->when($staff && $this->relationLoaded('assignee'), fn () => $this->assignee ? ['id' => $this->assignee->id, 'name' => $this->assignee->name] : null),
            'document' => $this->when($staff && $detail && $this->relationLoaded('salesDocument'), fn () => $this->salesDocument ? ['id' => $this->salesDocument->id, 'kind' => $this->salesDocument->kind, 'number' => $this->salesDocument->number()] : null),
            'created_at' => $this->when($staff, fn () => $this->created_at?->toISOString()),
            'tags' => $this->when($staff && $this->resource->getAttribute('tag_names') !== null, fn () => $this->tag_names),
            // Values of the company's own fields, when the list asks for them as columns.
            'fields' => $this->when($staff && $this->resource->getAttribute('field_values') !== null, fn () => $this->field_values),
            'editable' => $this->when($staff, fn () => $this->isEditable()),
            'signer_name' => $this->when($detail, fn () => $this->signer_name),
            'signature' => $this->when($detail && $this->status === 'accepted', fn () => $this->signature),
            'initials_image' => $this->when($detail && $this->status === 'accepted', fn () => $this->initials_image),
            'asks_initials' => $this->when($detail, fn () => $this->status === 'sent' && AgreementMerge::asksInitials((string) $this->content)),
            'customer' => $this->whenLoaded('customerAccount', fn () => $this->customerAccount ? ['id' => $this->customerAccount->id, 'name' => $this->customerAccount->name] : null),
            'lead' => $this->when($staff, fn () => $this->lead ? ['id' => $this->lead->id, 'name' => $this->lead->name] : null),
            'revision' => $this->when($staff, fn () => $this->revision),
            'created_by' => $this->when($staff && $detail, fn () => $this->creator?->name),
            'signer_email' => $this->when($staff && $detail, fn () => $this->signer_email),
            'signer_ip' => $this->when($staff && $detail, fn () => $this->signer_ip),
            'voided_at' => $this->when($staff, fn () => $this->voided_at?->toISOString()),
            'last_emailed_at' => $this->when($staff, fn () => $this->last_emailed_at?->toISOString()),
            'public_path' => $this->when($staff && $this->status !== 'draft' && ! $this->hidden_from_customer, fn () => $this->publicPath()),
        ];
    }
}
