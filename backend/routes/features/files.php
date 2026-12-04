<?php

use App\Http\Controllers\Api\V1\CustomerFileController;
use Illuminate\Support\Facades\Route;

Route::prefix('files')->controller(CustomerFileController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store')->middleware('throttle:12,1,customer-files-upload');
    Route::get('accounts', 'accounts');
    Route::get('trash', 'trash');
    Route::post('trash/{id}/restore', 'restore')->whereNumber('id');
    Route::get('{id}/download', 'download')->whereNumber('id');
    Route::patch('{id}/sharing', 'share')->whereNumber('id');
    Route::delete('{id}', 'destroy')->whereNumber('id');
});
