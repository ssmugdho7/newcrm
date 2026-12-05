<?php

use App\Http\Controllers\Api\V1\SupportTicketController;
use Illuminate\Support\Facades\Route;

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
