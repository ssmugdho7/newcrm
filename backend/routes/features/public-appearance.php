<?php

use App\Http\Controllers\Api\V1\AppearanceController;
use Illuminate\Support\Facades\Route;

Route::get('public/appearance', [AppearanceController::class, 'published']);
Route::get('public/appearance/media/{id}', [AppearanceController::class, 'image'])->whereUuid('id');
