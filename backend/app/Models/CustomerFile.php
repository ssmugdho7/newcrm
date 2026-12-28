<?php

namespace App\Models;

use App\Enums\UserRole;
use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['customer_account_id', 'uploaded_by', 'name', 'blob_id', 'size', 'link_url', 'customer_visible', 'customer_upload'])]
#[Hidden(['blob_id', 'uploaded_by', 'deleted_by'])]
class CustomerFile extends Model
{
    use HasCrmTrash;

    /** Record types a file can be attached to, with their link column. */
    public const RECORD_COLUMNS = ['agreement' => 'agreement_id', 'sales-document' => 'sales_document_id', 'expense' => 'expense_id', 'lead' => 'lead_id', 'task' => 'task_id', 'note' => 'record_note_id'];

    /** What an attachment of a contract or proposal is. With a label, and shared, the customer sees it on the page where they sign. */
    public const LABELS = ['exhibit', 'warranty', 'photos', 'insurance', 'permit', 'other'];

    /** Documents, phone photos (including HEIC) and office files. */
    public const TYPES = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'txt', 'csv', 'doc', 'docx', 'xls', 'xlsx'];

    public const MAX_KB = 10240;

    protected function casts(): array
    {
        return ['customer_visible' => 'boolean', 'customer_upload' => 'boolean', 'signed_with' => 'boolean'];
    }

    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        if ($user->hasPermission(Permissions::FILES_MANAGE)) {
            $this->forStaff($query, $user);

            return;
        }

        $query->where('customer_account_id', $user->customer_account_id)
            ->where(fn (Builder $scope) => $scope->where('customer_visible', true)
                ->orWhere(fn (Builder $owner) => $owner->where('customer_upload', true)->where('uploaded_by', $user->id))
                ->orWhereHas('contacts', fn (Builder $contact) => $contact->whereKey($user->id)));
    }

    /** Without the attachments of contracts and to-dos this person may not open. */
    #[Scope]
    protected function forStaff(Builder $query, User $user): void
    {
        // Files on notes are only on their note, where private ones stay private.
        $query->whereNull('record_note_id');
        if ($user->role !== UserRole::Staff) {
            return;
        }
        // Whether they may open the contract, not whether it is in Trash.
        $query->where(fn (Builder $any) => $any->whereNull('agreement_id')->orWhereHas('agreement', fn (Builder $contract) => $contract->withTrashed()))
            // A to-do without a project is between the people on it.
            ->where(fn (Builder $any) => $any->whereNull('task_id')->orWhereNotNull('project_id')->orWhereHas('task', fn (Builder $task) => $task->withTrashed()->visibleToStaff($user)));
    }

    #[Scope]
    protected function ownedByContact(Builder $query, User $user): void
    {
        $query->where('customer_account_id', $user->customer_account_id)
            ->where('customer_upload', true)
            ->where('uploaded_by', $user->id);
    }

    /** Contacts this file is shared with one by one, while customer_visible is off. */
    public function contacts(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'customer_file_contacts');
    }

    /** A Dropbox or Google Drive address over https, or null. */
    public static function cloudLink(?string $url): ?string
    {
        $url = trim((string) $url);
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));

        return str_starts_with(strtolower($url), 'https://') && filter_var($url, FILTER_VALIDATE_URL) && strlen($url) <= 2048
            && preg_match('/^((www|dl)\.)?dropbox\.com$|^(drive|docs)\.google\.com$/', $host) === 1 && parse_url($url, PHP_URL_USER) === null ? $url : null;
    }

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function note(): BelongsTo
    {
        return $this->belongsTo(RecordNote::class, 'record_note_id');
    }

    /** Name in the Trash list, which administrators read, so a file on a private note doesn't show its name. */
    public function getTrashTitleAttribute(): string
    {
        return $this->record_note_id !== null && $this->note()->withTrashed()->where('is_private', true)->exists() ? 'File on a private note' : $this->name;
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class, 'customer_account_id');
    }

    public function storagePath(): string
    {
        return 'customer-files/'.$this->blob_id;
    }
}
