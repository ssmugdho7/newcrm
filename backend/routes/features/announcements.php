<?php

use App\Http\Controllers\Api\V1\AnnouncementController;
use Illuminate\Support\Facades\Route;

Route::prefix('announcements')->controller(AnnouncementController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::get('manage', 'manage');
    Route::post('/', 'store');
    Route::get('{announcement}', 'show')->whereNumber('announcement');
    Route::patch('{announcement}', 'update')->whereNumber('announcement');
    Route::delete('{announcement}', 'destroy')->whereNumber('announcement');
    Route::post('{announcement}/dismiss', 'dismiss')->whereNumber('announcement');
});
