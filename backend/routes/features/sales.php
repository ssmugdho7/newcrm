<?php

use App\Http\Controllers\Api\V1\AccountStatementController;
use App\Http\Controllers\Api\V1\OnlinePaymentController;
use App\Http\Controllers\Api\V1\SalesDocumentController;
use App\Http\Controllers\Api\V1\SalesItemController;
use App\Http\Controllers\Api\V1\SalesItemImportController;
use App\Http\Controllers\Api\V1\SalesSettingsController;
use App\Http\Controllers\Api\V1\SalesWorkspaceController;
use App\Http\Controllers\Api\V1\StoreController;
use Illuminate\Support\Facades\Route;

Route::prefix('sales/documents')->controller(SalesDocumentController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('{document}', 'show')->whereNumber('document')->name('sales.show');
    Route::get('{document}/pdf', 'pdf')->whereNumber('document')->middleware('throttle:30,1');
    Route::patch('{document}', 'update')->whereNumber('document');
    Route::post('{document}/transition', 'transition')->whereNumber('document');
    Route::post('{document}/convert', 'convert')->whereNumber('document');
    Route::post('{document}/stop-recurring', 'stopRecurring')->whereNumber('document');
    Route::post('{document}/send', 'send')->whereNumber('document')->middleware('throttle:20,1');
    Route::delete('{document}', 'destroy')->whereNumber('document');
});

// The estimate, invoice and payment pages around the documents.
Route::prefix('sales')->controller(SalesWorkspaceController::class)->group(function (): void {
    Route::get('summary', 'summary');
    Route::get('options', 'options');
    Route::get('documents/export', 'export')->middleware('throttle:20,1,sales-export');
    Route::post('documents/{document}/copy', 'copy')->whereNumber('document');
    Route::post('documents/{document}/answer', 'answer')->whereNumber('document');
    Route::patch('documents/{document}/details', 'details')->whereNumber('document');
    Route::get('documents/{document}/tasks', 'tasks')->whereNumber('document');
    Route::get('payments', 'payments');
    Route::get('payments/export', 'exportPayments')->middleware('throttle:20,1,payments-export');
    Route::get('payments/{payment}/pdf', 'receipt')->whereNumber('payment')->middleware('throttle:30,1,receipt-pdf');
});

Route::prefix('portal/documents')->controller(SalesDocumentController::class)->group(function (): void {
    Route::get('/', 'portalIndex');
    Route::get('{document}', 'portalShow')->whereNumber('document')->name('portal.documents.show');
    Route::get('{document}/pdf', 'portalPdf')->whereNumber('document')->middleware('throttle:30,1');
    Route::post('{document}/answer', 'portalAnswer')->whereNumber('document')->middleware('throttle:10,1,portal-estimate-answer')->name('portal.documents.answer');
});
Route::get('portal/documents/{document}/payment', [OnlinePaymentController::class, 'portalShow'])->whereNumber('document');
Route::post('portal/documents/{document}/payment', [OnlinePaymentController::class, 'portalPay'])->whereNumber('document')->middleware('throttle:6,1');

// Online store: staff keep the catalog (sales.view / sales.manage); customers with the invoices right order.
Route::get('store/products', [StoreController::class, 'index']);
Route::post('store/products', [StoreController::class, 'store']);
Route::post('store/products/{product}', [StoreController::class, 'update'])->whereNumber('product');
Route::delete('store/products/{product}', [StoreController::class, 'destroy'])->whereNumber('product');
Route::get('store/products/{product}/image', [StoreController::class, 'staffImage'])->whereNumber('product');
Route::post('portal/store/orders', [StoreController::class, 'order'])->middleware('throttle:10,1');

Route::get('customers/{customer}/statement', [AccountStatementController::class, 'show'])->whereNumber('customer');
Route::get('customers/{customer}/statement/pdf', [AccountStatementController::class, 'pdf'])->whereNumber('customer');
Route::post('customers/{customer}/statement/send', [AccountStatementController::class, 'send'])->whereNumber('customer')->middleware('throttle:30,1,statement-send');
Route::get('portal/statement', [AccountStatementController::class, 'portal']);

Route::prefix('sales/settings')->controller(SalesSettingsController::class)->group(function (): void {
    Route::get('/', 'show');
    Route::put('numbering', 'updateNumbering');
    Route::put('pdf-layout', 'updatePdfLayout');
    Route::put('defaults', 'updateDefaults');
    Route::post('company', 'updateCompany');
    Route::post('taxes', 'storeTax');
    Route::patch('taxes/{tax}', 'updateTax')->whereNumber('tax');
});

Route::post('sales/items/import', [SalesItemImportController::class, 'store'])->middleware('throttle:20,1,item-import');
Route::prefix('sales/items')->controller(SalesItemController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::patch('{item}', 'update')->whereNumber('item');
    Route::delete('{item}', 'destroy')->whereNumber('item');
    Route::post('groups', 'storeGroup');
    Route::patch('groups/{group}', 'updateGroup')->whereNumber('group');
    Route::delete('groups/{group}', 'destroyGroup')->whereNumber('group');
});
