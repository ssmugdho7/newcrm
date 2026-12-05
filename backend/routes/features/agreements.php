<?php

use App\Http\Controllers\Api\V1\AgreementController;
use Illuminate\Support\Facades\Route;

Route::prefix('agreements')->controller(AgreementController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store')->name('agreements.store');
    Route::get('{agreement}', 'show')->whereNumber('agreement')->name('agreements.show');
    Route::patch('{agreement}', 'update')->whereNumber('agreement')->name('agreements.update');
    Route::post('{agreement}/transition', 'transition')->whereNumber('agreement')->name('agreements.transition');
    Route::post('{agreement}/send', 'send')->whereNumber('agreement')->middleware('throttle:20,1');
    Route::delete('{agreement}', 'destroy')->whereNumber('agreement');
});

Route::prefix('portal/agreements')->controller(AgreementController::class)->group(function (): void {
    Route::get('/', 'portalIndex');
    Route::get('{agreement}', 'portalShow')->whereNumber('agreement')->name('portal.agreements.show');
    Route::post('{agreement}/answer', 'portalAnswer')->whereNumber('agreement')->middleware('throttle:10,1')->name('portal.agreements.answer');
});
