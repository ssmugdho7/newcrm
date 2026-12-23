<?php

use App\Http\Controllers\Api\V1\SupportDepartmentController;
use App\Http\Controllers\Api\V1\SupportPredefinedReplyController;
use App\Http\Controllers\Api\V1\SupportServiceController;
use App\Http\Controllers\Api\V1\SupportTicketController;
use App\Http\Controllers\Api\V1\SupportWorkspaceController;
use Illuminate\Support\Facades\Route;

Route::prefix('support/tickets')->controller(SupportWorkspaceController::class)->group(function (): void {
    Route::get('summary', 'summary');
    Route::get('export', 'export');
    Route::post('bulk', 'bulk')->middleware('throttle:30,1,support-bulk');
    Route::post('merge', 'merge')->middleware('throttle:30,1,support-merge');
});

Route::prefix('support/tickets')->controller(SupportTicketController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::get('contacts', 'contacts');
    Route::post('/', 'store')->middleware('throttle:20,1,support-create');
    Route::get('{id}', 'show')->whereNumber('id');
    Route::post('{id}/replies', 'reply')->whereNumber('id')->middleware('throttle:30,1,support-reply');
    Route::patch('{id}', 'update')->whereNumber('id');
    Route::delete('{id}', 'destroy')->whereNumber('id');
    Route::get('{id}/attachments/{attachment}', 'attachment')->whereNumber(['id', 'attachment']);
});

Route::prefix('support/departments')->controller(SupportDepartmentController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::patch('{department}', 'update')->whereNumber('department');
    Route::delete('{department}', 'destroy')->whereNumber('department');
    Route::post('{department}/mail-check', 'checkMail')->whereNumber('department')->middleware('throttle:6,1,support-mail-check');
});

Route::prefix('support/services')->controller(SupportServiceController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::patch('{service}', 'update')->whereNumber('service');
    Route::delete('{service}', 'destroy')->whereNumber('service');
});

Route::prefix('support/predefined-replies')->controller(SupportPredefinedReplyController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('{reply}', 'show')->whereNumber('reply');
    Route::patch('{reply}', 'update')->whereNumber('reply');
    Route::delete('{reply}', 'destroy')->whereNumber('reply');
});
