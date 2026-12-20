<?php

use App\Http\Controllers\Api\V1\SolarController;
use App\Http\Controllers\Api\V1\SolarSettingsController;
use Illuminate\Support\Facades\Route;

Route::prefix('solar')->group(function (): void {
    Route::controller(SolarController::class)->group(function (): void {
        Route::get('analyses', 'index');
        // Each new analysis may call two paid Google APIs.
        Route::post('analyses', 'store')->middleware('throttle:20,1,solar-analyses');
        Route::get('analyses/{analysis}', 'show')->whereNumber('analysis');
        Route::delete('analyses/{analysis}', 'destroy')->whereNumber('analysis');
        Route::post('analyses/{analysis}/lead', 'makeLead')->whereNumber('analysis');
        Route::post('analyses/{analysis}/proposals', 'proposal')->whereNumber('analysis');
        Route::post('analyses/{analysis}/contracts', 'contract')->whereNumber('analysis');
        Route::post('proposals/{proposal}/send', 'sendProposal')->whereNumber('proposal')->middleware('throttle:20,1,solar-send');
        Route::post('proposals/{proposal}/comments', 'comment')->whereNumber('proposal');
    });
    Route::controller(SolarSettingsController::class)->group(function (): void {
        Route::get('settings', 'show');
        Route::put('settings', 'update');
        Route::post('equipment', 'storeEquipment');
        Route::put('equipment/{equipment}', 'updateEquipment')->whereNumber('equipment');
        Route::delete('equipment/{equipment}', 'destroyEquipment')->whereNumber('equipment');
        Route::post('utilities', 'storeUtility');
        Route::put('utilities/{utility}', 'updateUtility')->whereNumber('utility');
        Route::delete('utilities/{utility}', 'destroyUtility')->whereNumber('utility');
    });
});
