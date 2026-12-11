<?php

use App\Http\Controllers\Api\V1\AppointmentController;
use App\Http\Controllers\Api\V1\CallLogController;
use App\Http\Controllers\Api\V1\CrewJobController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\RecordNoteController;
use App\Http\Controllers\Api\V1\ReminderController;
use Illuminate\Support\Facades\Route;

Route::get('appointments', [AppointmentController::class, 'index']);
Route::post('appointments', [AppointmentController::class, 'store']);
Route::get('appointments/{appointment}', [AppointmentController::class, 'show'])->whereNumber('appointment');
Route::put('appointments/{appointment}', [AppointmentController::class, 'update'])->whereNumber('appointment');
Route::delete('appointments/{appointment}', [AppointmentController::class, 'destroy'])->whereNumber('appointment');
Route::get('appointment-options', [AppointmentController::class, 'options']);
Route::get('portal/appointments', [AppointmentController::class, 'portal']);
Route::get('my-jobs', [CrewJobController::class, 'index']);
Route::post('appointments/{appointment}/updates', [CrewJobController::class, 'store'])->whereNumber('appointment')->middleware('throttle:20,1,crew-updates');

Route::get('reminders', [ReminderController::class, 'index']);
Route::post('reminders', [ReminderController::class, 'store']);
Route::patch('reminders/{reminder}', [ReminderController::class, 'update'])->whereNumber('reminder');
Route::delete('reminders/{reminder}', [ReminderController::class, 'destroy'])->whereNumber('reminder');

Route::get('call-logs', [CallLogController::class, 'index']);
Route::post('call-logs', [CallLogController::class, 'store']);
Route::delete('call-logs/{call}', [CallLogController::class, 'destroy'])->whereNumber('call');

Route::get('record-notes', [RecordNoteController::class, 'index']);
Route::post('record-notes', [RecordNoteController::class, 'store']);
Route::patch('record-notes/{note}', [RecordNoteController::class, 'update'])->whereNumber('note');
Route::delete('record-notes/{note}', [RecordNoteController::class, 'destroy'])->whereNumber('note');

Route::get('notifications', [NotificationController::class, 'index']);
Route::post('notifications/read', [NotificationController::class, 'read']);
