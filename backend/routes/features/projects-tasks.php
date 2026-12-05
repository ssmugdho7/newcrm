<?php

use App\Http\Controllers\Api\V1\ProjectController;
use App\Http\Controllers\Api\V1\StaffProjectController;
use App\Http\Controllers\Api\V1\TaskController;
use Illuminate\Support\Facades\Route;

Route::get('portal/projects/{project}', [ProjectController::class, 'show'])->whereNumber('project');
Route::get('project-account-options', [StaffProjectController::class, 'accounts']);
Route::get('projects', [StaffProjectController::class, 'index']);
Route::post('projects', [StaffProjectController::class, 'store']);
Route::get('projects/{project}', [StaffProjectController::class, 'show'])->whereNumber('project');
Route::put('projects/{project}', [StaffProjectController::class, 'update'])->whereNumber('project');
Route::delete('projects/{project}', [StaffProjectController::class, 'destroy'])->whereNumber('project');
Route::get('tasks', [TaskController::class, 'index']);
Route::post('tasks', [TaskController::class, 'store']);
Route::get('tasks/{task}', [TaskController::class, 'show'])->whereNumber('task');
Route::put('tasks/{task}', [TaskController::class, 'update'])->whereNumber('task');
Route::patch('tasks/{task}/status', [TaskController::class, 'updateStatus'])->whereNumber('task');
Route::delete('tasks/{task}', [TaskController::class, 'destroy'])->whereNumber('task');
Route::post('tasks/{task}/follow', [TaskController::class, 'follow'])->whereNumber('task');
Route::delete('tasks/{task}/follow', [TaskController::class, 'unfollow'])->whereNumber('task');

require __DIR__.'/project-milestones.php';
