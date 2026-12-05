<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A file sent with a support ticket or reply, stored privately under support-attachments/. */
class SupportAttachment extends Model
{
    public const MAX_FILES = 5;

    protected $fillable = ['support_ticket_id', 'support_reply_id', 'uploaded_by', 'name', 'blob_id', 'size'];

    public function storagePath(): string
    {
        return 'support-attachments/'.$this->blob_id;
    }
}
