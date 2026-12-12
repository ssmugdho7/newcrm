<?php

use App\Http\Controllers\Api\V1\StaffPersonalDetailsController;
use App\Http\Controllers\Api\V1\TeamController;
use Illuminate\Support\Facades\Route;

Route::get('team', [TeamController::class, 'index']);
Route::get('team/export', [TeamController::class, 'export']);
Route::get('team/{member}', [TeamController::class, 'show'])->whereNumber('member');
Route::put('team/{member}', [TeamController::class, 'update'])->whereNumber('member');
Route::post('team/{member}/reveal', [TeamController::class, 'reveal'])->whereNumber('member')->middleware('throttle:20,1');

// Personal details: each staff member's own on their profile, everyone's for HR.
Route::get('profile/personal-details', [StaffPersonalDetailsController::class, 'showOwn']);
Route::put('profile/personal-details', [StaffPersonalDetailsController::class, 'updateOwn']);
Route::get('team/{member}/personal-details', [StaffPersonalDetailsController::class, 'show'])->whereNumber('member');
Route::put('team/{member}/personal-details', [StaffPersonalDetailsController::class, 'update'])->whereNumber('member');
