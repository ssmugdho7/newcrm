<?php

use App\Http\Controllers\Api\V1\ProjectFieldController;
use App\Http\Controllers\Api\V1\ProjectFileController;
use Illuminate\Support\Facades\Route;

Route::get('portal/projects/{project}/field', [ProjectFieldController::class, 'portalIndex'])->whereNumber('project');
Route::get('portal/projects/{project}/photos/{photo}', [ProjectFieldController::class, 'portalImage'])->whereNumber(['project', 'photo']);
Route::post('portal/projects/{project}/signoffs', [ProjectFieldController::class, 'portalSign'])->whereNumber('project')->middleware('throttle:10,1');

Route::get('projects/{project}/field', [ProjectFieldController::class, 'index'])->whereNumber('project');
Route::post('projects/{project}/photos', [ProjectFieldController::class, 'upload'])->whereNumber('project');
Route::get('projects/{project}/photos/{photo}', [ProjectFieldController::class, 'image'])->whereNumber(['project', 'photo']);
Route::patch('projects/{project}/photos/{photo}', [ProjectFieldController::class, 'update'])->whereNumber(['project', 'photo']);
Route::delete('projects/{project}/photos/{photo}', [ProjectFieldController::class, 'destroy'])->whereNumber(['project', 'photo']);
Route::post('projects/{project}/signoffs', [ProjectFieldController::class, 'sign'])->whereNumber('project');
Route::get('projects/{project}/files', [ProjectFileController::class, 'index'])->whereNumber('project');
Route::post('projects/{project}/files', [ProjectFileController::class, 'store'])->whereNumber('project')->middleware('throttle:12,1,project-files-upload');
Route::get('projects/{project}/files/{file}', [ProjectFileController::class, 'download'])->whereNumber(['project', 'file']);
