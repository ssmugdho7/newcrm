<?php

namespace App\Services\Appearance;

use App\Models\AppearanceSetting;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

class AppearanceService
{
    public const DEFAULTS = [
        'brand_name' => 'Smart Choice',
        // The line under (or beside) the brand name, and whether it sits on one line or two.
        'brand_tagline' => 'Contractors USA',
        'brand_layout' => 'two_lines',
        // The "Powered by" link under the sign-in form; an empty name hides it.
        'powered_by' => 'SmartChoice',
        'powered_by_url' => 'https://justsmartchoice.com',
        'staff_headline' => 'Manage your leads in one place',
        'customer_headline' => 'See where your project stands',
        'primary_color' => '#245ba0',
        'primary_text_color' => '#ffffff',
        'background_color' => '#f2f5f9',
        'surface_color' => '#ffffff',
        'text_color' => '#16243a',
        'foreground_alt' => '',
    ];

    public const SLOTS = ['background', 'foreground', 'logo', 'logo_dark', 'contract_logo', 'favicon'];

    public const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

    public function published(): array
    {
        return $this->presentation(AppearanceSetting::findOrFail(AppearanceSetting::SINGLETON_ID));
    }

    private function presentation(AppearanceSetting $setting): array
    {
        return array_replace(self::DEFAULTS, Arr::only($setting->theme, array_keys(self::DEFAULTS))) + [
            ...array_combine(
                array_map(fn (string $slot): string => $slot.'_image', self::SLOTS),
                array_map(fn (string $slot): ?string => $setting->media[$slot]['id'] ?? null, self::SLOTS),
            ),
        ];
    }

    public function save(array $fields, array $uploads): array
    {
        $this->validatePalette($fields);
        $media = [];
        try {
            foreach ($uploads as $slot => $file) {
                $media[$slot] = $this->store($file);
            }

            [$presentation, $replaced] = DB::transaction(function () use ($fields, $media): array {
                $setting = AppearanceSetting::lockForUpdate()->findOrFail(AppearanceSetting::SINGLETON_ID);
                $replaced = Arr::only($setting->media, array_keys($media));
                $setting->theme = $fields;
                $setting->media = array_replace($setting->media, $media);
                $setting->save();

                return [$this->presentation($setting), $replaced];
            });
        } catch (Throwable $error) {
            $this->removeFiles($media);

            throw $error;
        }

        $this->removeFiles($replaced);

        return $presentation;
    }

    public function clearImage(string $slot): void
    {
        $old = DB::transaction(function () use ($slot): array {
            $setting = AppearanceSetting::lockForUpdate()->findOrFail(AppearanceSetting::SINGLETON_ID);
            $old = Arr::only($setting->media, [$slot]);
            $setting->media = Arr::except($setting->media, [$slot]);
            $setting->save();

            return $old;
        });

        $this->removeFiles($old);
    }

    public function currentImage(string $id): ?array
    {
        $setting = AppearanceSetting::findOrFail(AppearanceSetting::SINGLETON_ID);
        foreach (self::SLOTS as $slot) {
            $media = $setting->media[$slot] ?? null;
            if (($media['id'] ?? null) === $id && in_array($media['mime'], self::TYPES, true)) {
                return ['path' => $this->path($id), 'mime' => $media['mime']];
            }
        }

        return null;
    }

    private function store(UploadedFile $file): array
    {
        $id = (string) Str::uuid();
        $mime = $file->getMimeType();
        $disk = Storage::disk('local');
        if (! in_array($mime, self::TYPES, true) || ! $disk->putFileAs('appearance', $file, $id)) {
            throw new RuntimeException('The site image could not be saved.');
        }

        return ['id' => $id, 'mime' => $mime];
    }

    private function removeFiles(array $media): void
    {
        foreach ($media as $image) {
            Storage::disk('local')->delete($this->path($image['id']));
        }
    }

    private function path(string $id): string
    {
        return 'appearance/'.$id;
    }

    private function validatePalette(array $palette): void
    {
        $errors = [];
        foreach ([
            ['text_color', 'background_color', 'Text must have enough contrast against the page background.'],
            ['text_color', 'surface_color', 'Text must have enough contrast against panels.'],
            ['primary_text_color', 'primary_color', 'Button text must have enough contrast against the primary color.'],
            ['primary_color', 'surface_color', 'The primary color must have enough contrast against panels to remain readable as a link.'],
            ['primary_color', 'background_color', 'The primary color must have enough contrast against the page background to remain readable as a link.'],
        ] as [$foreground, $background, $message]) {
            $values = [$this->luminance($palette[$foreground]), $this->luminance($palette[$background])];
            if ((max($values) + 0.05) / (min($values) + 0.05) < 4.5) {
                $errors[$foreground][] = $message;
            }
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function luminance(string $hex): float
    {
        $channels = array_map(function (string $channel): float {
            $value = hexdec($channel) / 255;

            return $value <= 0.04045 ? $value / 12.92 : (($value + 0.055) / 1.055) ** 2.4;
        }, str_split(substr($hex, 1), 2));

        return 0.2126 * $channels[0] + 0.7152 * $channels[1] + 0.0722 * $channels[2];
    }
}
