<?php

use App\Http\Controllers\Api\V1\SalesDocumentController;
use App\Http\Controllers\Api\V1\SalesSettingsController;
use Illuminate\Support\Facades\Route;

Route::prefix('sales/documents')->controller(SalesDocumentController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('{document}', 'show')->whereNumber('document')->name('sales.show');
    Route::patch('{document}', 'update')->whereNumber('document');
    Route::post('{document}/transition', 'transition')->whereNumber('document');
    Route::post('{document}/convert', 'convert')->whereNumber('document');
    Route::post('{document}/stop-recurring', 'stopRecurring')->whereNumber('document');
    Route::post('{document}/send', 'send')->whereNumber('document')->middleware('throttle:20,1');
    Route::delete('{document}', 'destroy')->whereNumber('document');
});

Route::prefix('portal/documents')->controller(SalesDocumentController::class)->group(function (): void {
    Route::get('/', 'portalIndex');
    Route::get('{document}', 'portalShow')->whereNumber('document')->name('portal.documents.show');
});

Route::prefix('sales/settings')->controller(SalesSettingsController::class)->group(function (): void {
    Route::get('/', 'show');
    Route::put('numbering', 'updateNumbering');
    Route::post('taxes', 'storeTax');
    Route::patch('taxes/{tax}', 'updateTax')->whereNumber('tax');
});
