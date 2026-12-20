<?php

use App\Http\Controllers\Api\V1\AppointmentController;
use App\Http\Controllers\Api\V1\BookingController;
use App\Http\Controllers\Api\V1\CalendarEventController;
use App\Http\Controllers\Api\V1\CallLogController;
use App\Http\Controllers\Api\V1\CrewJobController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\RecordNoteController;
use App\Http\Controllers\Api\V1\ReminderController;
use App\Http\Controllers\Api\V1\StaffLinkController;
use App\Http\Controllers\Api\V1\TodoController;
use Illuminate\Support\Facades\Route;

Route::get('appointments', [AppointmentController::class, 'index']);
Route::post('appointments', [AppointmentController::class, 'store']);
Route::get('appointments/{appointment}', [AppointmentController::class, 'show'])->whereNumber('appointment');
Route::put('appointments/{appointment}', [AppointmentController::class, 'update'])->whereNumber('appointment');
Route::delete('appointments/{appointment}', [AppointmentController::class, 'destroy'])->whereNumber('appointment');
Route::post('appointments/{appointment}/booking', [BookingController::class, 'decide'])->whereNumber('appointment');
Route::get('booking/settings', [BookingController::class, 'settings']);
Route::put('booking/settings', [BookingController::class, 'updateSettings']);
Route::put('booking/hours', [BookingController::class, 'updateHours']);
Route::post('booking/services', [BookingController::class, 'storeService']);
Route::put('booking/services/{service}', [BookingController::class, 'updateService'])->whereNumber('service');
Route::delete('booking/services/{service}', [BookingController::class, 'destroyService'])->whereNumber('service');
Route::get('appointment-options', [AppointmentController::class, 'options']);
Route::get('portal/appointments', [AppointmentController::class, 'portal']);
Route::get('my-jobs', [CrewJobController::class, 'index']);
Route::post('appointments/{appointment}/updates', [CrewJobController::class, 'store'])->whereNumber('appointment')->middleware('throttle:20,1,crew-updates');

Route::get('calendar-events', [CalendarEventController::class, 'index']);
Route::post('calendar-events', [CalendarEventController::class, 'store']);
Route::get('calendar-events/{event}', [CalendarEventController::class, 'show'])->whereNumber('event');
Route::put('calendar-events/{event}', [CalendarEventController::class, 'update'])->whereNumber('event');
Route::delete('calendar-events/{event}', [CalendarEventController::class, 'destroy'])->whereNumber('event');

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

// Links and suppliers staff keep at hand.
Route::get('links', [StaffLinkController::class, 'index']);
Route::post('links', [StaffLinkController::class, 'store'])->middleware('throttle:60,1,staff-links');
Route::patch('links/{link}', [StaffLinkController::class, 'update'])->whereNumber('link');
Route::delete('links/{link}', [StaffLinkController::class, 'destroy'])->whereNumber('link');
Route::get('todos', [TodoController::class, 'index']);
Route::post('todos', [TodoController::class, 'store'])->middleware('throttle:60,1,todos');
Route::post('todos/reorder', [TodoController::class, 'reorder'])->middleware('throttle:120,1,todo-moves');
Route::patch('todos/{todo}', [TodoController::class, 'update'])->whereNumber('todo');
Route::delete('todos/{todo}', [TodoController::class, 'destroy'])->whereNumber('todo');
