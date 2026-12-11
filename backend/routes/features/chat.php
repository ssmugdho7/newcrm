<?php

use App\Http\Controllers\Api\V1\ChatController;
use Illuminate\Support\Facades\Route;

Route::prefix('chat')->controller(ChatController::class)->group(function (): void {
    Route::get('rooms', 'index');
    Route::post('rooms', 'store')->middleware('throttle:30,1,chat-room');
    Route::get('rooms/{room}', 'show')->whereNumber('room');
    Route::patch('rooms/{room}', 'update')->whereNumber('room');
    Route::delete('rooms/{room}', 'destroy')->whereNumber('room');
    Route::post('rooms/{room}/leave', 'leave')->whereNumber('room');
    Route::post('rooms/{room}/read', 'read')->whereNumber('room');
    Route::post('rooms/{room}/messages', 'send')->whereNumber('room')->middleware('throttle:60,1,chat-send');
    Route::patch('messages/{message}', 'edit')->whereNumber('message');
    Route::delete('messages/{message}', 'remove')->whereNumber('message');
    Route::post('messages/{message}/reaction', 'react')->whereNumber('message')->middleware('throttle:60,1,chat-react');
    Route::get('messages/{message}/file', 'file')->whereNumber('message');
});
