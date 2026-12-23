<?php

use App\Http\Controllers\Api\V1\ProjectController;
use App\Http\Controllers\Api\V1\ProjectStatusController;
use App\Http\Controllers\Api\V1\ProjectWorkspaceController;
use App\Http\Controllers\Api\V1\StaffProjectController;
use App\Http\Controllers\Api\V1\TaskController;
use App\Http\Controllers\Api\V1\TaskWorkspaceController;
use Illuminate\Support\Facades\Route;

Route::get('portal/projects/{project}', [ProjectController::class, 'show'])->whereNumber('project');
Route::get('project-account-options', [StaffProjectController::class, 'accounts']);
Route::get('projects', [StaffProjectController::class, 'index']);
Route::post('projects', [StaffProjectController::class, 'store']);
Route::get('projects/summary', [ProjectWorkspaceController::class, 'summary']);
Route::get('projects/export', [ProjectWorkspaceController::class, 'export']);
Route::get('projects/timelines', [ProjectWorkspaceController::class, 'timelines']);
Route::post('projects/bulk', [ProjectWorkspaceController::class, 'bulk']);
Route::get('projects/{project}/overview', [ProjectWorkspaceController::class, 'overview'])->whereNumber('project');
Route::get('projects/{project}/gantt', [ProjectWorkspaceController::class, 'gantt'])->whereNumber('project');
Route::patch('projects/{project}/status', [ProjectWorkspaceController::class, 'status'])->whereNumber('project');
Route::patch('projects/{project}/timeline', [ProjectWorkspaceController::class, 'timeline'])->whereNumber('project');
Route::put('projects/{project}/pin', [ProjectWorkspaceController::class, 'pin'])->whereNumber('project');
Route::post('projects/{project}/copy', [ProjectWorkspaceController::class, 'copy'])->whereNumber('project');
Route::get('projects/{project}/billables', [ProjectWorkspaceController::class, 'billables'])->whereNumber('project');
Route::post('projects/{project}/invoice', [ProjectWorkspaceController::class, 'invoice'])->whereNumber('project');
Route::get('project-statuses', [ProjectStatusController::class, 'index']);
Route::post('project-statuses', [ProjectStatusController::class, 'store']);
Route::put('project-statuses/order', [ProjectStatusController::class, 'order']);
Route::patch('project-statuses/{status}', [ProjectStatusController::class, 'update'])->whereNumber('status');
Route::delete('project-statuses/{status}', [ProjectStatusController::class, 'destroy'])->whereNumber('status');
Route::get('projects/{project}', [StaffProjectController::class, 'show'])->whereNumber('project');
Route::put('projects/{project}', [StaffProjectController::class, 'update'])->whereNumber('project');
Route::delete('projects/{project}', [StaffProjectController::class, 'destroy'])->whereNumber('project');
Route::get('tasks', [TaskController::class, 'index']);
Route::post('tasks', [TaskController::class, 'store']);
Route::get('tasks/summary', [TaskWorkspaceController::class, 'summary']);
Route::get('tasks/export', [TaskWorkspaceController::class, 'export']);
Route::get('tasks/overview', [TaskWorkspaceController::class, 'overview']);
Route::post('tasks/bulk', [TaskWorkspaceController::class, 'bulk']);
Route::post('tasks/{task}/copy', [TaskWorkspaceController::class, 'copy'])->whereNumber('task');
Route::get('tasks/{task}', [TaskController::class, 'show'])->whereNumber('task');
Route::put('tasks/{task}', [TaskController::class, 'update'])->whereNumber('task');
Route::patch('tasks/{task}/status', [TaskController::class, 'updateStatus'])->whereNumber('task');
Route::delete('tasks/{task}', [TaskController::class, 'destroy'])->whereNumber('task');
Route::post('tasks/{task}/follow', [TaskController::class, 'follow'])->whereNumber('task');
Route::delete('tasks/{task}/follow', [TaskController::class, 'unfollow'])->whereNumber('task');

require __DIR__.'/project-milestones.php';
