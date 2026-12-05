<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['customer_account_id', 'uploaded_by', 'name', 'blob_id', 'size', 'customer_visible', 'customer_upload'])]
#[Hidden(['blob_id', 'uploaded_by', 'deleted_by'])]
class CustomerFile extends Model
{
    use HasCrmTrash;

    /** Record types a file can be attached to, with their link column. */
    public const RECORD_COLUMNS = ['agreement' => 'agreement_id', 'sales-document' => 'sales_document_id', 'expense' => 'expense_id'];

    /** Documents, phone photos (including HEIC) and office files. */
    public const TYPES = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'txt', 'csv', 'doc', 'docx', 'xls', 'xlsx'];

    public const MAX_KB = 10240;

    protected function casts(): array
    {
        return ['customer_visible' => 'boolean', 'customer_upload' => 'boolean'];
    }

    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        if ($user->hasPermission(Permissions::FILES_MANAGE)) {
            return;
        }

        $query->where('customer_account_id', $user->customer_account_id)
            ->where(fn (Builder $scope) => $scope->where('customer_visible', true)
                ->orWhere(fn (Builder $owner) => $owner->where('customer_upload', true)->where('uploaded_by', $user->id)));
    }

    #[Scope]
    protected function ownedByContact(Builder $query, User $user): void
    {
        $query->where('customer_account_id', $user->customer_account_id)
            ->where('customer_upload', true)
            ->where('uploaded_by', $user->id);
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
