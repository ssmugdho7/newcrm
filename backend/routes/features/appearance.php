<?php

use App\Http\Controllers\Api\V1\AppearanceController;
use Illuminate\Support\Facades\Route;

Route::get('appearance', [AppearanceController::class, 'edit']);
Route::post('appearance', [AppearanceController::class, 'update']);
Route::delete('appearance/images/{slot}', [AppearanceController::class, 'clearImage'])->whereIn('slot', ['background', 'foreground']);
