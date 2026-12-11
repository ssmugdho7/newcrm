<?php

use App\Http\Controllers\Api\V1\CustomFieldController;
use App\Http\Controllers\Api\V1\CustomFieldValueController;
use Illuminate\Support\Facades\Route;

Route::get('custom-fields', [CustomFieldController::class, 'index']);
Route::post('custom-fields', [CustomFieldController::class, 'store']);
Route::patch('custom-fields/{field}', [CustomFieldController::class, 'update'])->whereNumber('field');
Route::post('custom-fields/{field}/reveal', [CustomFieldValueController::class, 'reveal'])->whereNumber('field')->middleware('throttle:20,1');
Route::get('custom-field-values', [CustomFieldValueController::class, 'index']);
Route::put('custom-field-values', [CustomFieldValueController::class, 'update']);
Route::get('portal/custom-fields', [CustomFieldValueController::class, 'portal']);
