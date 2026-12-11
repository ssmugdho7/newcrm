<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** An image used inside article HTML. Its random hash is its public address: /content-images/{hash}. */
class ContentImage extends Model
{
    public const UPDATED_AT = null;

    public const TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

    public const MAX_BYTES = 5 * 1024 * 1024;

    public function storagePath(): string
    {
        return 'content-images/'.$this->hash;
    }

    public function publicPath(): string
    {
        return '/content-images/'.$this->hash;
    }
}
