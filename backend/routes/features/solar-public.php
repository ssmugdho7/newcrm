<?php

use App\Http\Controllers\Api\V1\SolarPublicController;
use Illuminate\Support\Facades\Route;

// The public solar calculator (off until turned on under Solar settings), the customer's report
// and proposal links (48-character random tokens, the old Solar Pro links' format).
Route::prefix('public/solar')->controller(SolarPublicController::class)->middleware('cache.headers:private;no_store')->group(function (): void {
    Route::get('calculator', 'calculator')->middleware('throttle:60,1');
    Route::post('estimate', 'estimate')->middleware('throttle:crm-solar');
    Route::get('reports/{token}', 'report')->where('token', '[a-f0-9]{48}')->middleware('throttle:60,1');
    Route::get('proposals/{token}', 'proposal')->where('token', '[a-f0-9]{48}')->middleware('throttle:60,1');
    Route::post('proposals/{token}/answer', 'answer')->where('token', '[a-f0-9]{48}')->middleware('throttle:10,1,solar-answer');
    Route::post('proposals/{token}/comments', 'comment')->where('token', '[a-f0-9]{48}')->middleware('throttle:10,1,solar-comment');
});
