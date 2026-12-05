<?php

use App\Http\Controllers\Api\V1\KnowledgeBaseController;
use Illuminate\Support\Facades\Route;

Route::prefix('knowledge-base')->controller(KnowledgeBaseController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('articles', 'store');
    Route::get('articles/{article}', 'show')->whereNumber('article');
    Route::patch('articles/{article}', 'update')->whereNumber('article');
    Route::delete('articles/{article}', 'destroy')->whereNumber('article');
    Route::post('groups', 'storeGroup');
    Route::patch('groups/{group}', 'updateGroup')->whereNumber('group');
    Route::delete('groups/{group}', 'destroyGroup')->whereNumber('group');
});
