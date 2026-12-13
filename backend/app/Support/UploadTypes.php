<?php

namespace App\Support;

use App\Models\CrmSetting;
use App\Models\CustomerFile;
use Illuminate\Validation\Rules\File;

/**
 * Which file types staff and customers may upload (customer, project and record files, ticket
 * attachments, team chat). An administrator picks from a fixed catalogue of document, image, audio,
 * video and archive types; types that a browser could run (HTML, SVG, scripts, programs) are never
 * offered. Files are always downloaded as attachments, never opened in the page.
 */
final class UploadTypes
{
    public const KEY = 'upload_types';

    /** @var array<string, string> extension => group shown to administrators */
    public const CATALOGUE = [
        'pdf' => 'Documents', 'doc' => 'Documents', 'docx' => 'Documents', 'rtf' => 'Documents', 'odt' => 'Documents', 'txt' => 'Documents',
        'xls' => 'Spreadsheets', 'xlsx' => 'Spreadsheets', 'csv' => 'Spreadsheets', 'ods' => 'Spreadsheets',
        'ppt' => 'Presentations', 'pptx' => 'Presentations',
        'jpg' => 'Images', 'jpeg' => 'Images', 'png' => 'Images', 'webp' => 'Images', 'gif' => 'Images', 'heic' => 'Images', 'heif' => 'Images', 'tiff' => 'Images', 'bmp' => 'Images', 'psd' => 'Images',
        'mp4' => 'Video', 'mov' => 'Video', 'webm' => 'Video',
        'mp3' => 'Audio', 'm4a' => 'Audio', 'wav' => 'Audio',
        'zip' => 'Archives', 'rar' => 'Archives',
    ];

    /** The extension a file's content is recognised as, where it differs from the usual name. */
    private const SEEN_AS = ['mp3' => ['mpga'], 'mov' => ['qt'], 'tiff' => ['tif'], 'm4a' => ['mp4a'], 'heic' => ['heif'], 'heif' => ['heic']];

    /** @return list<string> */
    public static function allowed(): array
    {
        $saved = CrmSetting::read(self::KEY);
        $types = is_array($saved) ? array_values(array_intersect(array_keys(self::CATALOGUE), $saved)) : [];

        return $types !== [] ? $types : CustomerFile::TYPES;
    }

    /** The validation rule for one uploaded file, with extra types (such as gif in chat) when given. */
    public static function rule(array $extra = []): File
    {
        $types = array_unique([...self::allowed(), ...$extra]);
        foreach ($types as $type) {
            array_push($types, ...(self::SEEN_AS[$type] ?? []));
        }

        return File::types(array_values(array_unique($types)))->max(CustomerFile::MAX_KB);
    }

    /** "pdf, jpg, png…" for error messages. */
    public static function label(array $extra = []): string
    {
        return implode(', ', array_unique([...self::allowed(), ...$extra]));
    }
}
