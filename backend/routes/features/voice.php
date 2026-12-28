<?php

use App\Http\Controllers\Api\V1\VoiceController;
use Illuminate\Support\Facades\Route;

// Voice commands on staff pages: the numbers behind spoken answers, and Claude for sentences the browser's own rules
// are not sure about. Daily limits for that are in the controller.
Route::middleware('module-open:voice')->group(function (): void {
    Route::get('voice', [VoiceController::class, 'show']);
    Route::get('voice/answers', [VoiceController::class, 'answers'])->middleware('throttle:60,1,voice-answers');
    Route::post('voice/think', [VoiceController::class, 'think'])->middleware('throttle:30,1,voice-think');
});
