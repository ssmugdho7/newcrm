<?php

use App\Http\Controllers\Api\V1\ProjectChangeOrderController;
use App\Http\Controllers\Api\V1\ProjectPermitController;
use App\Http\Controllers\Api\V1\ProjectScopeController;
use Illuminate\Support\Facades\Route;

Route::get('projects/{project}/permits', [ProjectPermitController::class, 'index'])->whereNumber('project');
Route::post('projects/{project}/permits', [ProjectPermitController::class, 'store'])->whereNumber('project');
Route::put('projects/{project}/permits/{permit}', [ProjectPermitController::class, 'update'])->whereNumber(['project', 'permit']);
Route::delete('projects/{project}/permits/{permit}', [ProjectPermitController::class, 'destroy'])->whereNumber(['project', 'permit']);

Route::get('projects/{project}/change-orders', [ProjectChangeOrderController::class, 'index'])->whereNumber('project');
Route::post('projects/{project}/change-orders', [ProjectChangeOrderController::class, 'store'])->whereNumber('project');
Route::put('projects/{project}/change-orders/{order}', [ProjectChangeOrderController::class, 'update'])->whereNumber(['project', 'order']);
Route::post('projects/{project}/change-orders/{order}/transition', [ProjectChangeOrderController::class, 'transition'])->whereNumber(['project', 'order']);
Route::delete('projects/{project}/change-orders/{order}', [ProjectChangeOrderController::class, 'destroy'])->whereNumber(['project', 'order']);
Route::get('projects/{project}/closeout-pdf', [ProjectChangeOrderController::class, 'closeout'])->whereNumber('project')->middleware('throttle:20,1,closeout-pdf');

Route::get('projects/{project}/scope', [ProjectScopeController::class, 'show'])->whereNumber('project');
Route::post('projects/{project}/scope-tasks', [ProjectScopeController::class, 'convert'])->whereNumber('project')->middleware('throttle:20,1');
