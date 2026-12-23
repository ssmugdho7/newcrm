<?php

use App\Http\Controllers\Api\V1\ProjectActivityController;
use App\Http\Controllers\Api\V1\TaskWorkController;
use App\Http\Controllers\Api\V1\TimeEntryController;
use Illuminate\Support\Facades\Route;

Route::post('tasks/{task}/checklist', [TaskWorkController::class, 'addChecklistItem'])->whereNumber('task');
Route::patch('task-checklist/{item}', [TaskWorkController::class, 'updateChecklistItem'])->whereNumber('item');
Route::delete('task-checklist/{item}', [TaskWorkController::class, 'deleteChecklistItem'])->whereNumber('item');
Route::get('checklist-templates', [TaskWorkController::class, 'templates']);
Route::post('checklist-templates', [TaskWorkController::class, 'addTemplate']);
Route::delete('checklist-templates/{template}', [TaskWorkController::class, 'deleteTemplate'])->whereNumber('template');
Route::post('tasks/{task}/comments', [TaskWorkController::class, 'addComment'])->whereNumber('task');
Route::delete('task-comments/{comment}', [TaskWorkController::class, 'deleteComment'])->whereNumber('comment');

Route::get('time-entries', [TimeEntryController::class, 'index']);
Route::get('timer', [TimeEntryController::class, 'current']);
Route::post('timer/stop', [TimeEntryController::class, 'stop']);
Route::post('tasks/{task}/timer', [TimeEntryController::class, 'start'])->whereNumber('task');
Route::post('tasks/{task}/time', [TimeEntryController::class, 'store'])->whereNumber('task');
Route::delete('time-entries/{entry}', [TimeEntryController::class, 'destroy'])->whereNumber('entry');

Route::get('projects/{project}/activity', [ProjectActivityController::class, 'index'])->whereNumber('project');
Route::get('projects/{project}/time', [TimeEntryController::class, 'projectSummary'])->whereNumber('project');
