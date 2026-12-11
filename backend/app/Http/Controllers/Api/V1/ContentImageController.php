<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ContentImage;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Serves images used inside article HTML. Articles are read by staff, customers and the public
 * help center, so the images are public; each one is addressed by an unguessable 40-character hash.
 */
class ContentImageController extends Controller
{
    public function show(string $hash): StreamedResponse
    {
        $image = ContentImage::query()->where('hash', $hash)->firstOrFail();
        abort_unless(Storage::disk('local')->exists($image->storagePath()), 404);

        return Storage::disk('local')->response($image->storagePath(), null, [
            'Content-Type' => $image->mime,
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'",
        ]);
    }
}
