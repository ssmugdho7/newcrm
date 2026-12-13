<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Services\Appearance\AppearanceService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class AppearanceController extends Controller
{
    public function published(AppearanceService $appearance): JsonResponse
    {
        return response()->json(['data' => $appearance->published()])->header('Cache-Control', 'no-store');
    }

    public function edit(Request $request, AppearanceService $appearance): JsonResponse
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);

        return $this->published($appearance);
    }

    public function update(Request $request, AppearanceService $appearance): JsonResponse
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);
        $color = ['required', 'string', 'regex:/\A#[0-9a-fA-F]{6}\z/'];
        $image = ['nullable', 'file', 'image', 'mimetypes:'.implode(',', AppearanceService::TYPES), 'max:1536', 'dimensions:max_width=4096,max_height=4096'];
        $validated = $request->validate([
            'brand_name' => ['required', 'string', 'max:48'],
            'brand_tagline' => ['nullable', 'string', 'max:48'],
            'brand_layout' => ['nullable', 'string', Rule::in(['one_line', 'two_lines'])],
            'powered_by' => ['nullable', 'string', 'max:48'],
            'powered_by_url' => ['nullable', 'string', 'max:200', 'regex:/\Ahttps:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/[^\s"<>]*)?\z/'],
            'staff_headline' => ['required', 'string', 'max:110'],
            'customer_headline' => ['required', 'string', 'max:110'],
            'primary_color' => $color,
            'primary_text_color' => $color,
            'background_color' => $color,
            'surface_color' => $color,
            'text_color' => $color,
            'foreground_alt' => ['nullable', 'string', 'max:120'],
            ...array_fill_keys(array_map(fn (string $slot): string => $slot.'_file', AppearanceService::SLOTS), $image),
            'favicon_file' => [...$image, 'dimensions:min_width=16,min_height=16,max_width=1024,max_height=1024'],
        ], [
            'favicon_file.dimensions' => 'Use a square image between 16 and 1024 pixels for the browser icon.',
            'powered_by_url.regex' => 'Enter a web address that starts with https://, like https://justsmartchoice.com.',
        ]);

        $fields = Arr::only($validated, array_keys(AppearanceService::DEFAULTS));
        $fields['foreground_alt'] ??= '';
        $fields['brand_tagline'] ??= '';
        $fields['brand_layout'] ??= 'two_lines';
        $fields['powered_by'] ??= '';
        $fields['powered_by_url'] ??= '';
        $uploads = [];
        foreach (AppearanceService::SLOTS as $slot) {
            if ($request->hasFile($slot.'_file')) {
                $uploads[$slot] = $request->file($slot.'_file');
            }
        }

        return response()->json(['data' => $appearance->save($fields, $uploads)]);
    }

    public function clearImage(Request $request, string $slot, AppearanceService $appearance): Response
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);
        abort_unless(in_array($slot, AppearanceService::SLOTS, true), 404);
        $request->validate([
            'confirmation' => ['required', function (string $attribute, mixed $value, Closure $fail): void {
                if ($value !== 'DELETE') {
                    $fail('Type DELETE to remove this image.');
                }
            }],
        ]);

        $appearance->clearImage($slot);

        return response()->noContent();
    }

    public function image(string $id, AppearanceService $appearance): Response
    {
        $media = $appearance->currentImage($id);
        abort_if($media === null, 404);
        $bytes = Storage::disk('local')->get($media['path']);
        abort_if($bytes === null, 404);

        return response($bytes, 200, [
            'Content-Type' => $media['mime'],
            'Cache-Control' => 'public, max-age=86400, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
