<?php

use App\Http\Controllers\Api\V1\TimeOffController;
use Illuminate\Support\Facades\Route;

Route::get('time-off', [TimeOffController::class, 'index']);
Route::post('time-off', [TimeOffController::class, 'store'])->middleware('throttle:20,1');
Route::post('time-off/{timeOff}/decision', [TimeOffController::class, 'decide'])->whereNumber('timeOff');
Route::post('time-off/{timeOff}/cancel', [TimeOffController::class, 'cancel'])->whereNumber('timeOff');
