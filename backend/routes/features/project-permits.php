<?php

use App\Http\Controllers\Api\V1\ProjectPermitController;
use Illuminate\Support\Facades\Route;

Route::get('projects/{project}/permits', [ProjectPermitController::class, 'index'])->whereNumber('project');
Route::post('projects/{project}/permits', [ProjectPermitController::class, 'store'])->whereNumber('project');
Route::put('projects/{project}/permits/{permit}', [ProjectPermitController::class, 'update'])->whereNumber(['project', 'permit']);
Route::delete('projects/{project}/permits/{permit}', [ProjectPermitController::class, 'destroy'])->whereNumber(['project', 'permit']);
