<?php

use App\Http\Controllers\Api\V1\AgreementCommentController;
use App\Http\Controllers\Api\V1\AgreementController;
use Illuminate\Support\Facades\Route;

Route::prefix('agreements')->controller(AgreementController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store')->name('agreements.store');
    Route::get('{agreement}', 'show')->whereNumber('agreement')->name('agreements.show');
    Route::get('{agreement}/pdf', 'pdf')->whereNumber('agreement')->middleware('throttle:30,1,agreement-pdf');
    Route::patch('{agreement}', 'update')->whereNumber('agreement')->name('agreements.update');
    Route::post('{agreement}/transition', 'transition')->whereNumber('agreement')->name('agreements.transition');
    Route::post('{agreement}/send', 'send')->whereNumber('agreement')->middleware('throttle:20,1');
    Route::post('{agreement}/clear-signature', 'clearSignature')->whereNumber('agreement')->name('agreements.clear-signature');
    Route::delete('{agreement}', 'destroy')->whereNumber('agreement');
});

Route::prefix('portal/agreements')->controller(AgreementController::class)->group(function (): void {
    Route::get('/', 'portalIndex');
    Route::get('{agreement}', 'portalShow')->whereNumber('agreement')->name('portal.agreements.show');
    Route::get('{agreement}/pdf', 'portalPdf')->whereNumber('agreement')->middleware('throttle:30,1,portal-agreement-pdf');
    Route::post('{agreement}/answer', 'portalAnswer')->whereNumber('agreement')->middleware('throttle:10,1')->name('portal.agreements.answer');
});

// Comments between staff and the customer on a contract or proposal.
Route::get('agreements/{agreement}/comments', [AgreementCommentController::class, 'index'])->whereNumber('agreement');
Route::post('agreements/{agreement}/comments', [AgreementCommentController::class, 'store'])->whereNumber('agreement')->middleware('throttle:30,1,agreement-comments');
Route::delete('agreement-comments/{comment}', [AgreementCommentController::class, 'destroy'])->whereNumber('comment');
Route::get('portal/agreements/{agreement}/comments', [AgreementCommentController::class, 'portalIndex'])->whereNumber('agreement');
Route::post('portal/agreements/{agreement}/comments', [AgreementCommentController::class, 'portalStore'])->whereNumber('agreement')->middleware('throttle:10,1,portal-agreement-comments');
