<?php

use App\Http\Controllers\Api\V1\CustomerFileController;
use App\Http\Controllers\Api\V1\RecordFileController;
use Illuminate\Support\Facades\Route;

Route::prefix('files')->controller(CustomerFileController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store')->middleware('throttle:12,1,customer-files-upload');
    Route::post('links', 'link')->middleware('throttle:30,1,customer-file-links');
    Route::get('accounts', 'accounts');
    Route::get('trash', 'trash');
    Route::post('trash/{id}/restore', 'restore')->whereNumber('id');
    Route::get('{id}/download', 'download')->whereNumber('id');
    Route::patch('{id}/sharing', 'share')->whereNumber('id');
    Route::delete('{id}', 'destroy')->whereNumber('id');
});

// Attachments on contracts, proposals, estimates, invoices, expenses, leads, tasks and notes.
Route::prefix('records/{type}/{id}/files')->controller(RecordFileController::class)
    ->whereIn('type', ['agreement', 'sales-document', 'expense', 'lead', 'task', 'note'])->whereNumber('id')->group(function (): void {
        Route::get('/', 'index');
        Route::post('/', 'store')->middleware('throttle:12,1,record-files-upload');
        Route::get('{file}', 'download')->whereNumber('file');
        Route::patch('{file}', 'update')->whereNumber('file');
        Route::delete('{file}', 'destroy')->whereNumber('file');
    });
