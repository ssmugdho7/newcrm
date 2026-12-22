<?php

use App\Http\Controllers\Api\V1\AlarmController;
use Illuminate\Support\Facades\Route;

Route::prefix('alarms')->controller(AlarmController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::put('{alarm}', 'update')->whereNumber('alarm');
    Route::delete('{alarm}', 'destroy')->whereNumber('alarm');
    Route::post('{alarm}/dismiss', 'dismiss')->whereNumber('alarm');
    Route::post('{alarm}/snooze', 'snooze')->whereNumber('alarm');
    Route::post('{alarm}/audio', 'uploadAudio')->whereNumber('alarm')->middleware('throttle:20,1,alarm-audio');
    Route::get('{alarm}/audio', 'audio')->whereNumber('alarm');
    Route::delete('{alarm}/audio', 'destroyAudio')->whereNumber('alarm');
});
