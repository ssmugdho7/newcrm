<?php

use App\Http\Controllers\Api\V1\TimeOffController;
use App\Http\Controllers\Api\V1\WorkLogController;
use Illuminate\Support\Facades\Route;

Route::get('time-off', [TimeOffController::class, 'index']);
Route::post('time-off', [TimeOffController::class, 'store'])->middleware('throttle:20,1');
Route::post('time-off/{timeOff}/decision', [TimeOffController::class, 'decide'])->whereNumber('timeOff');
Route::post('time-off/{timeOff}/cancel', [TimeOffController::class, 'cancel'])->whereNumber('timeOff');

Route::get('work-log', [WorkLogController::class, 'index']);
Route::post('work-log', [WorkLogController::class, 'store'])->middleware('throttle:60,1');
Route::put('work-log/{entry}', [WorkLogController::class, 'update'])->whereNumber('entry');
Route::delete('work-log/{entry}', [WorkLogController::class, 'destroy'])->whereNumber('entry');
