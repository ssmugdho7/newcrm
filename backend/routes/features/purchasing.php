<?php

use App\Http\Controllers\Api\V1\PurchaseOrderController;
use App\Http\Controllers\Api\V1\VendorController;
use Illuminate\Support\Facades\Route;

Route::get('vendors', [VendorController::class, 'index']);
Route::post('vendors', [VendorController::class, 'store']);
Route::get('vendors/{vendor}', [VendorController::class, 'show'])->whereNumber('vendor');
Route::patch('vendors/{vendor}', [VendorController::class, 'update'])->whereNumber('vendor');
Route::delete('vendors/{vendor}', [VendorController::class, 'destroy'])->whereNumber('vendor');

Route::prefix('purchase-orders')->controller(PurchaseOrderController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('options', 'options');
    Route::get('{order}', 'show')->whereNumber('order');
    Route::patch('{order}', 'update')->whereNumber('order');
    Route::post('{order}/transition', 'transition')->whereNumber('order');
    Route::post('{order}/expense', 'recordExpense')->whereNumber('order');
    Route::delete('{order}', 'destroy')->whereNumber('order');
});
Route::post('vendors/{vendor}/files', [VendorController::class, 'upload'])->whereNumber('vendor');
Route::get('vendors/{vendor}/files/{file}', [VendorController::class, 'download'])->whereNumber(['vendor', 'file']);
Route::delete('vendors/{vendor}/files/{file}', [VendorController::class, 'destroyFile'])->whereNumber(['vendor', 'file']);
