<?php

use App\Http\Controllers\Api\V1\ExpenseController;
use App\Http\Controllers\Api\V1\FinanceReportController;
use App\Http\Controllers\Api\V1\SalesPaymentController;
use Illuminate\Support\Facades\Route;

Route::post('sales/documents/{document}/payments', [SalesPaymentController::class, 'store'])->whereNumber('document');
Route::delete('sales/payments/{payment}', [SalesPaymentController::class, 'destroy'])->whereNumber('payment');

Route::prefix('expenses')->controller(ExpenseController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('{expense}', 'show')->whereNumber('expense');
    Route::patch('{expense}', 'update')->whereNumber('expense');
    Route::delete('{expense}', 'destroy')->whereNumber('expense');
});

Route::get('finance/summary', [FinanceReportController::class, 'summary']);
Route::get('finance/options', [FinanceReportController::class, 'options']);
Route::post('sales/documents/{document}/apply-credit', [SalesPaymentController::class, 'applyCredit'])->whereNumber('document');
