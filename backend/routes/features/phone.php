<?php

use App\Http\Controllers\Api\V1\PhoneController;
use Illuminate\Support\Facades\Route;

Route::prefix('phone')->controller(PhoneController::class)->group(function (): void {
    Route::get('overview', 'overview');
    Route::post('browser-token', 'browserToken')->middleware('throttle:20,1,phone-token');
    Route::get('staff', 'staff');
    Route::get('conversations', 'conversations');
    Route::get('texts', 'texts');
    Route::post('texts', 'send')->middleware('throttle:30,1,phone-texts');
    Route::post('texts/read', 'markRead');
    Route::get('calls', 'calls');
    Route::post('calls', 'call')->middleware('throttle:20,1,phone-calls');
    Route::patch('calls/{call}', 'updateCall')->whereNumber('call');
    Route::get('calls/{call}/recording', 'recording')->whereNumber('call');
    Route::put('my-phone', 'myPhone');
    Route::get('settings', 'settings');
    Route::put('settings', 'updateSettings');
});
