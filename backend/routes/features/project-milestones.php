<?php

use App\Http\Controllers\Api\V1\MilestoneController;
use Illuminate\Support\Facades\Route;

Route::get('portal/projects/{project}/milestones', [MilestoneController::class, 'portalIndex'])->whereNumber('project');
Route::get('projects/{project}/milestones', [MilestoneController::class, 'index'])->whereNumber('project');
Route::post('projects/{project}/milestones', [MilestoneController::class, 'store'])->whereNumber('project');
Route::put('projects/{project}/milestones/{milestone}', [MilestoneController::class, 'update'])->whereNumber(['project', 'milestone']);
Route::delete('projects/{project}/milestones/{milestone}', [MilestoneController::class, 'destroy'])->whereNumber(['project', 'milestone']);
