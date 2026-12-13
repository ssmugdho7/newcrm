<?php

use App\Http\Controllers\Api\V1\MediaLibraryController;
use Illuminate\Support\Facades\Route;

// Staff media library: folders and files with private, team or public folders (see MediaLibrary).
Route::prefix('media')->controller(MediaLibraryController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('folders', 'storeFolder')->middleware('throttle:60,1,media-folders');
    Route::patch('folders/{folder}', 'updateFolder')->whereNumber('folder');
    Route::delete('folders/{folder}', 'destroyFolder')->whereNumber('folder');
    Route::post('files', 'storeFile')->middleware('throttle:120,1,media-uploads');
    Route::patch('files/{file}', 'updateFile')->whereNumber('file');
    Route::delete('files/{file}', 'destroyFile')->whereNumber('file');
    Route::get('files/{file}/download', 'download')->whereNumber('file')->middleware('throttle:300,1,media-downloads');
});
