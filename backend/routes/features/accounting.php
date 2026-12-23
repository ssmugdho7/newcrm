<?php

use App\Http\Controllers\Api\V1\AccountingController;
use App\Http\Controllers\Api\V1\AccountingExportController;
use App\Http\Controllers\Api\V1\BankFeedController;
use App\Http\Controllers\Api\V1\BankTransactionController;
use App\Http\Controllers\Api\V1\LedgerBudgetController;
use App\Http\Controllers\Api\V1\LedgerCheckController;
use App\Http\Controllers\Api\V1\LedgerReconciliationController;
use App\Support\Ledger\TableReports;
use Illuminate\Support\Facades\Route;

Route::prefix('accounting')->controller(AccountingController::class)->group(function (): void {
    Route::get('accounts', 'accounts');
    Route::post('accounts', 'storeAccount');
    Route::patch('accounts/{account}', 'updateAccount')->whereNumber('account');
    Route::delete('accounts/{account}', 'destroyAccount')->whereNumber('account');
    Route::get('entries', 'entries');
    Route::post('entries', 'storeEntry');
    Route::get('entries/{entry}', 'showEntry')->whereNumber('entry');
    Route::put('entries/{entry}', 'updateEntry')->whereNumber('entry');
    Route::delete('entries/{entry}', 'destroyEntry')->whereNumber('entry');
    Route::get('reports/{report}', 'report')->whereIn('report', ['profit-and-loss', 'balance-sheet', 'trial-balance', 'general-ledger', ...TableReports::names()]);
    Route::get('reports/{report}/csv', 'reportCsv')->whereIn('report', TableReports::names())->middleware('throttle:20,1,accounting-report-csv');
    Route::get('settings', 'settings');
    Route::put('settings', 'updateSettings');
    Route::post('rebuild', 'rebuild')->middleware('throttle:6,1,ledger-rebuild');
});

Route::prefix('accounting')->group(function (): void {
    Route::get('checks', [LedgerCheckController::class, 'index']);
    Route::post('checks', [LedgerCheckController::class, 'store']);
    Route::get('checks/{check}', [LedgerCheckController::class, 'show'])->whereNumber('check');
    Route::put('checks/{check}', [LedgerCheckController::class, 'update'])->whereNumber('check');
    Route::post('checks/{check}/void', [LedgerCheckController::class, 'void'])->whereNumber('check');

    Route::get('reconciliations', [LedgerReconciliationController::class, 'index']);
    Route::post('reconciliations', [LedgerReconciliationController::class, 'store']);
    Route::get('reconciliations/{reconciliation}', [LedgerReconciliationController::class, 'show'])->whereNumber('reconciliation');
    Route::patch('reconciliations/{reconciliation}', [LedgerReconciliationController::class, 'update'])->whereNumber('reconciliation');
    Route::post('reconciliations/{reconciliation}/finish', [LedgerReconciliationController::class, 'finish'])->whereNumber('reconciliation');
    Route::delete('reconciliations/{reconciliation}', [LedgerReconciliationController::class, 'destroy'])->whereNumber('reconciliation');

    Route::get('budgets', [LedgerBudgetController::class, 'index']);
    Route::post('budgets', [LedgerBudgetController::class, 'store']);
    Route::get('budgets/{budget}', [LedgerBudgetController::class, 'show'])->whereNumber('budget');
    Route::patch('budgets/{budget}', [LedgerBudgetController::class, 'update'])->whereNumber('budget');
    Route::delete('budgets/{budget}', [LedgerBudgetController::class, 'destroy'])->whereNumber('budget');

    Route::controller(BankFeedController::class)->prefix('bank')->group(function (): void {
        Route::get('', 'index');
        Route::post('link', 'link')->middleware('throttle:10,1,bank-link');
        Route::post('link/finish', 'finishLink')->middleware('throttle:20,1,bank-link-finish');
        Route::post('import', 'import')->middleware('throttle:20,1,bank-import');
        Route::patch('feeds/{feed}', 'update')->whereNumber('feed');
        Route::post('connections/{connection}/sync', 'sync')->whereNumber('connection')->middleware('throttle:20,1,bank-sync');
        Route::delete('connections/{connection}', 'disconnect')->whereNumber('connection');
    });
    Route::controller(BankTransactionController::class)->prefix('bank/transactions')->group(function (): void {
        Route::get('', 'index');
        Route::post('confirm', 'confirm');
        Route::get('{transaction}', 'show')->whereNumber('transaction');
        Route::post('{transaction}/sort', 'sort')->whereNumber('transaction');
        Route::post('{transaction}/exclude', 'exclude')->whereNumber('transaction');
        Route::post('{transaction}/undo', 'undo')->whereNumber('transaction');
    });

    Route::get('export/{file}', AccountingExportController::class)->whereIn('file', AccountingExportController::FILES)->middleware('throttle:20,1,accounting-export');
});
