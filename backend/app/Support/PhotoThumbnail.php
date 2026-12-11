<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Small JPEG copies of site photos for the gallery. Phone photos are several MB each, and a job can
 * have hundreds. Made on first view and kept next to the original.
 */
class PhotoThumbnail
{
    public const WIDTH = 640;

    /** Larger pictures would need too much memory on shared hosting, so the original is sent. */
    private const MAX_PIXELS = 25_000_000;

    public static function path(string $original): string
    {
        return $original.'-thumb';
    }

    /** The thumbnail's storage path, or null when the original should be sent instead. */
    public static function make(string $original): ?string
    {
        $disk = Storage::disk('local');
        $path = self::path($original);
        if ($disk->exists($path)) {
            return $path;
        }
        if (! function_exists('imagecreatefromstring') || ! $disk->exists($original)) {
            return null;
        }
        try {
            $file = $disk->path($original);
            $info = @getimagesize($file);
            if ($info === false || $info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > self::MAX_PIXELS) {
                return null;
            }
            $image = @imagecreatefromstring((string) $disk->get($original));
            if ($image === false) {
                return null;
            }
            if ($info[0] > self::WIDTH) {
                $image = imagescale($image, self::WIDTH) ?: $image;
            }
            // Phones store the picture sideways with a turn instruction, which a new JPEG doesn't carry.
            $turn = match ($info['mime'] === 'image/jpeg' && function_exists('exif_read_data') ? (@exif_read_data($file)['Orientation'] ?? 1) : 1) {
                3 => 180, 6 => 270, 8 => 90, default => 0,
            };
            if ($turn !== 0) {
                $image = imagerotate($image, $turn, 0) ?: $image;
            }
            $flat = imagecreatetruecolor(imagesx($image), imagesy($image));
            imagefill($flat, 0, 0, (int) imagecolorallocate($flat, 255, 255, 255));
            imagecopy($flat, $image, 0, 0, 0, 0, imagesx($image), imagesy($image));
            ob_start();
            imagejpeg($flat, null, 78);

            return $disk->put($path, (string) ob_get_clean()) ? $path : null;
        } catch (Throwable) {
            return null;
        }
    }
}
