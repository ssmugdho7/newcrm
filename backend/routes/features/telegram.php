<?php

use App\Http\Controllers\Api\V1\TelegramController;
use Illuminate\Support\Facades\Route;

Route::prefix('telegram')->controller(TelegramController::class)->group(function (): void {
    Route::get('settings', 'show');
    Route::put('settings', 'update');
    Route::post('test', 'test')->middleware('throttle:10,1,telegram-test');
    Route::get('recent-chats', 'recentChats')->middleware('throttle:10,1,telegram-chats');
});
