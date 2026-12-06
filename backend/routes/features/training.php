<?php

use App\Http\Controllers\Api\V1\TrainingController;
use Illuminate\Support\Facades\Route;

Route::prefix('training')->controller(TrainingController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('books', 'storeBook');
    Route::get('books/{book}', 'showBook')->whereNumber('book');
    Route::patch('books/{book}', 'updateBook')->whereNumber('book');
    Route::delete('books/{book}', 'destroyBook')->whereNumber('book');
    Route::post('articles', 'storeArticle');
    Route::get('articles/{article}', 'showArticle')->whereNumber('article');
    Route::patch('articles/{article}', 'updateArticle')->whereNumber('article');
    Route::delete('articles/{article}', 'destroyArticle')->whereNumber('article');
});
