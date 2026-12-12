<?php

use App\Http\Controllers\Api\V1\AppearanceController;
use App\Http\Controllers\Api\V1\UploadTypesController;
use App\Services\Appearance\AppearanceService;
use Illuminate\Support\Facades\Route;

Route::get('appearance', [AppearanceController::class, 'edit']);
Route::post('appearance', [AppearanceController::class, 'update']);
Route::delete('appearance/images/{slot}', [AppearanceController::class, 'clearImage'])->whereIn('slot', AppearanceService::SLOTS);

Route::get('settings/upload-types', [UploadTypesController::class, 'show']);
Route::put('settings/upload-types', [UploadTypesController::class, 'update']);
