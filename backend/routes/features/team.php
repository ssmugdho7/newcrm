<?php

use App\Http\Controllers\Api\V1\TeamController;
use Illuminate\Support\Facades\Route;

Route::get('team', [TeamController::class, 'index']);
Route::get('team/export', [TeamController::class, 'export']);
Route::get('team/{member}', [TeamController::class, 'show'])->whereNumber('member');
Route::put('team/{member}', [TeamController::class, 'update'])->whereNumber('member');
Route::post('team/{member}/reveal', [TeamController::class, 'reveal'])->whereNumber('member')->middleware('throttle:20,1');
