<?php

use App\Http\Controllers\Api\V1\VoiceController;
use Illuminate\Support\Facades\Route;

// Voice commands on staff pages, only for sentences the browser's own rules are not sure about. Daily limits are in the controller.
Route::get('voice', [VoiceController::class, 'show']);
Route::post('voice/think', [VoiceController::class, 'think'])->middleware('throttle:30,1,voice-think');
