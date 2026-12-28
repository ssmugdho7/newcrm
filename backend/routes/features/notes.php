<?php

use App\Http\Controllers\Api\V1\NoteController;
use Illuminate\Support\Facades\Route;

// Every note in one list (the legacy Notes module). The notes on one record are under record-notes.
Route::prefix('notes')->controller(NoteController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store')->middleware('throttle:60,1,notes');
    Route::get('setup', 'setup');
    Route::put('color', 'color');
    Route::get('export', 'export')->middleware('throttle:20,1,notes-export');
    Route::post('import', 'import')->middleware('throttle:20,1,notes-import');
    Route::post('bulk', 'bulk');
    Route::get('records/{source}', 'records')->where('source', '[a-z0-9_]+');
    Route::post('labels/{kind}', 'label')->whereIn('kind', ['source', 'type']);
    Route::patch('labels/{kind}/{label}', 'label')->whereIn('kind', ['source', 'type'])->whereNumber('label');
    Route::delete('labels/{kind}/{label}', 'removeLabel')->whereIn('kind', ['source', 'type'])->whereNumber('label');
    Route::get('{note}', 'show')->whereNumber('note');
    Route::patch('{note}', 'update')->whereNumber('note');
    Route::delete('{note}', 'destroy')->whereNumber('note');
    Route::post('{note}/share', 'share')->whereNumber('note');
    Route::delete('{note}/share', 'unshare')->whereNumber('note');
});
