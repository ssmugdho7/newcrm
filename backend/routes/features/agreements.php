<?php

use App\Http\Controllers\Api\V1\AgreementCommentController;
use App\Http\Controllers\Api\V1\AgreementController;
use App\Http\Controllers\Api\V1\ContractController;
use App\Http\Controllers\Api\V1\ContractWorkController;
use App\Http\Controllers\Api\V1\ProposalController;
use Illuminate\Support\Facades\Route;

Route::prefix('agreements')->controller(AgreementController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store')->name('agreements.store');
    Route::get('{agreement}', 'show')->whereNumber('agreement')->name('agreements.show');
    Route::get('{agreement}/preview', 'preview')->whereNumber('agreement')->name('agreements.preview');
    Route::get('{agreement}/pdf', 'pdf')->whereNumber('agreement')->middleware('throttle:30,1,agreement-pdf');
    Route::patch('{agreement}', 'update')->whereNumber('agreement')->name('agreements.update');
    Route::post('{agreement}/transition', 'transition')->whereNumber('agreement')->name('agreements.transition');
    Route::post('{agreement}/send', 'send')->whereNumber('agreement')->middleware('throttle:20,1');
    Route::post('{agreement}/clear-signature', 'clearSignature')->whereNumber('agreement')->name('agreements.clear-signature');
    Route::delete('{agreement}', 'destroy')->whereNumber('agreement');
});

// The contracts page around the text: summary, types, file, copies, renewals, tasks and the fields used.
Route::controller(ContractController::class)->group(function (): void {
    Route::get('contracts/summary', 'summary');
    Route::get('contracts/export', 'export')->middleware('throttle:20,1,contract-export');
    Route::get('contracts/options', 'options');
    Route::post('contracts/live-fields', 'live')->middleware('throttle:120,1,contract-live-fields');
    Route::get('contract-types', 'types');
    Route::post('contract-types', 'storeType');
    Route::patch('contract-types/{type}', 'updateType')->whereNumber('type');
    Route::delete('contract-types/{type}', 'destroyType')->whereNumber('type');
    Route::patch('agreements/{agreement}/details', 'details')->whereNumber('agreement');
    Route::post('agreements/{agreement}/copy', 'copy')->whereNumber('agreement')->middleware('throttle:20,1,agreement-copy');
    Route::post('agreements/{agreement}/mark-signed', 'markSigned')->whereNumber('agreement');
    Route::get('agreements/{agreement}/fields', 'fields')->whereNumber('agreement');
    Route::get('agreements/{agreement}/tasks', 'tasks')->whereNumber('agreement');
    Route::get('agreements/{agreement}/renewals', 'renewals')->whereNumber('agreement');
    Route::post('agreements/{agreement}/renewals', 'renew')->whereNumber('agreement');
    Route::delete('agreements/{agreement}/renewals/{renewal}', 'undoRenewal')->whereNumber(['agreement', 'renewal']);
});

// The work around a contract: milestones, and the invoices and estimates that belong to it.
Route::prefix('agreements/{agreement}')->whereNumber(['agreement', 'milestone', 'document'])->controller(ContractWorkController::class)->group(function (): void {
    Route::get('milestones', 'milestones');
    Route::post('milestones', 'storeMilestone');
    Route::patch('milestones/{milestone}', 'updateMilestone');
    Route::delete('milestones/{milestone}', 'destroyMilestone');
    Route::get('documents', 'documents');
    Route::put('documents/{document}', 'linkDocument');
});

// The proposals page: list, counters, board, file, moving between states, and turning one into an estimate or invoice.
Route::prefix('proposals')->controller(ProposalController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::get('summary', 'summary');
    Route::get('board', 'board');
    Route::get('export', 'export')->middleware('throttle:20,1,proposal-export');
    Route::post('{agreement}/state', 'move')->whereNumber('agreement');
    Route::post('{agreement}/convert', 'convert')->whereNumber('agreement')->middleware('throttle:20,1,proposal-convert');
});

Route::prefix('portal/agreements')->controller(AgreementController::class)->group(function (): void {
    Route::get('/', 'portalIndex');
    Route::get('{agreement}', 'portalShow')->whereNumber('agreement')->name('portal.agreements.show');
    Route::get('{agreement}/pdf', 'portalPdf')->whereNumber('agreement')->middleware('throttle:30,1,portal-agreement-pdf');
    Route::get('{agreement}/files/{file}', 'portalFile')->whereNumber(['agreement', 'file'])->middleware('throttle:30,1,portal-agreement-files');
    Route::post('{agreement}/answer', 'portalAnswer')->whereNumber('agreement')->middleware('throttle:10,1')->name('portal.agreements.answer');
});

// Comments between staff and the customer on a contract or proposal.
Route::get('agreements/{agreement}/comments', [AgreementCommentController::class, 'index'])->whereNumber('agreement');
Route::post('agreements/{agreement}/comments', [AgreementCommentController::class, 'store'])->whereNumber('agreement')->middleware('throttle:30,1,agreement-comments');
Route::delete('agreement-comments/{comment}', [AgreementCommentController::class, 'destroy'])->whereNumber('comment');
Route::get('portal/agreements/{agreement}/comments', [AgreementCommentController::class, 'portalIndex'])->whereNumber('agreement');
Route::post('portal/agreements/{agreement}/comments', [AgreementCommentController::class, 'portalStore'])->whereNumber('agreement')->middleware('throttle:10,1,portal-agreement-comments');
