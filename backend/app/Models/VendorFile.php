<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A document kept on a vendor's record, stored privately under vendor-files/. */
class VendorFile extends Model
{
    protected $fillable = ['vendor_id', 'name', 'blob_id', 'size', 'uploaded_by'];

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function storagePath(): string
    {
        return 'vendor-files/'.$this->blob_id;
    }
}
