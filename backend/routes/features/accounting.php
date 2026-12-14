<?php

use App\Http\Controllers\Api\V1\AccountingController;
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
    Route::get('reports/{report}', 'report')->whereIn('report', ['profit-and-loss', 'balance-sheet', 'trial-balance', 'general-ledger']);
    Route::get('settings', 'settings');
    Route::put('settings', 'updateSettings');
    Route::post('rebuild', 'rebuild')->middleware('throttle:6,1,ledger-rebuild');
});
