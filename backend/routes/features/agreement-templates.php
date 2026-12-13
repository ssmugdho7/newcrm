<?php

use App\Http\Controllers\Api\V1\AgreementTemplateController;
use Illuminate\Support\Facades\Route;

// Reusable contract and proposal text, and the merge fields that can go in it.
Route::prefix('agreement-templates')->controller(AgreementTemplateController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('fields', 'fields');
    Route::post('images', 'image')->middleware('throttle:30,1,agreement-images');
    Route::get('{template}', 'show')->whereNumber('template');
    Route::patch('{template}', 'update')->whereNumber('template');
    Route::delete('{template}', 'destroy')->whereNumber('template');
});
