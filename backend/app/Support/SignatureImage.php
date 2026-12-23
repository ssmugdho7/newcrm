<?php

namespace App\Support;

use Illuminate\Validation\ValidationException;

/** Checks a signature drawn on the signature pad: a PNG data URL with real PNG bytes of a sensible size. */
final class SignatureImage
{
    public static function check(string $signature, string $field = 'signature'): void
    {
        $fail = fn () => throw ValidationException::withMessages([$field => $field === 'signature' ? 'Draw your signature in the box.' : 'Draw your initials in the box.']);
        if (! str_starts_with($signature, 'data:image/png;base64,') || strlen($signature) > 700_000) {
            $fail();
        }
        $bytes = base64_decode(substr($signature, 22), true);
        $size = $bytes === false ? false : @getimagesizefromstring($bytes);
        if ($size === false || $size[2] !== IMAGETYPE_PNG || $size[0] > 2000 || $size[1] > 1000 || strlen($bytes) < 200) {
            $fail();
        }
    }
}
