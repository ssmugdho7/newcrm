<?php

use App\Http\Controllers\Api\V1\AppearanceController;
use App\Http\Controllers\Api\V1\SalesDocumentController;
use Illuminate\Support\Facades\Route;

Route::get('public/appearance', [AppearanceController::class, 'published']);
Route::get('public/appearance/media/{id}', [AppearanceController::class, 'image'])->whereUuid('id');

// Customer document links from emails (also the legacy CRM's /invoice/{id}/{hash} links).
Route::get('public/documents/{kind}/{document}/{hash}', [SalesDocumentController::class, 'publicShow'])
    ->whereIn('kind', ['invoice', 'estimate'])->whereNumber('document')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:60,1', 'cache.headers:private;no_store'])->name('public.documents.show');
