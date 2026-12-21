<?php

use App\Http\Controllers\Api\V1\JobApplicationController;
use App\Http\Controllers\Api\V1\StaffActivityController;
use App\Http\Controllers\Api\V1\StaffPersonalDetailsController;
use App\Http\Controllers\Api\V1\TeamController;
use Illuminate\Support\Facades\Route;

// Job applications from the public form (team and payroll grant).
Route::get('job-applications', [JobApplicationController::class, 'index']);
Route::get('job-applications/{application}', [JobApplicationController::class, 'show'])->whereNumber('application');
Route::patch('job-applications/{application}', [JobApplicationController::class, 'update'])->whereNumber('application');
Route::delete('job-applications/{application}', [JobApplicationController::class, 'destroy'])->whereNumber('application');
Route::get('job-applications/{application}/files/{file}', [JobApplicationController::class, 'download'])->whereNumber(['application', 'file']);
// Active time in the CRM: every staff page reports its own person, team managers read everyone's.
Route::post('staff-activity', [StaffActivityController::class, 'heartbeat'])->middleware('throttle:60,1,staff-activity');
Route::get('profile/staff-activity', [StaffActivityController::class, 'own']);
Route::get('team/activity', [StaffActivityController::class, 'index']);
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
