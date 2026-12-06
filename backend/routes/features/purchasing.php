<?php

use App\Http\Controllers\Api\V1\ProjectVendorController;
use App\Http\Controllers\Api\V1\PurchaseOrderController;
use App\Http\Controllers\Api\V1\PurchaseOrderLinkController;
use App\Http\Controllers\Api\V1\PurchasingItemController;
use App\Http\Controllers\Api\V1\VendorApplicationController;
use App\Http\Controllers\Api\V1\VendorBillController;
use App\Http\Controllers\Api\V1\VendorContractController;
use App\Http\Controllers\Api\V1\VendorContractTemplateController;
use App\Http\Controllers\Api\V1\VendorController;
use App\Http\Controllers\Api\V1\VendorPortalController;
use App\Http\Controllers\Api\V1\VendorQuoteController;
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
    Route::post('{order}/email', [PurchaseOrderLinkController::class, 'email'])->whereNumber('order')->middleware('throttle:20,1,purchase-order-email');
    Route::delete('{order}', 'destroy')->whereNumber('order');
});
Route::post('vendors/{vendor}/files', [VendorController::class, 'upload'])->whereNumber('vendor');
Route::post('vendors/{vendor}/application', [VendorApplicationController::class, 'review'])->whereNumber('vendor');
Route::post('vendors/{vendor}/portal', [VendorPortalController::class, 'update'])->whereNumber('vendor')->middleware('throttle:20,1,vendor-portal');
Route::get('vendors/{vendor}/files/{file}', [VendorController::class, 'download'])->whereNumber(['vendor', 'file']);
Route::delete('vendors/{vendor}/files/{file}', [VendorController::class, 'destroyFile'])->whereNumber(['vendor', 'file']);

Route::prefix('vendor-contracts')->controller(VendorContractController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('options', 'options');
    Route::get('{contract}', 'show')->whereNumber('contract');
    Route::patch('{contract}', 'update')->whereNumber('contract');
    Route::post('{contract}/transition', 'transition')->whereNumber('contract')->middleware('throttle:20,1,vendor-contract-send');
    Route::post('{contract}/countersign', 'countersign')->whereNumber('contract');
    Route::delete('{contract}', 'destroy')->whereNumber('contract');
});
Route::prefix('vendor-contract-templates')->controller(VendorContractTemplateController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::patch('{template}', 'update')->whereNumber('template');
    Route::delete('{template}', 'destroy')->whereNumber('template');
});

Route::get('projects/{project}/vendors', [ProjectVendorController::class, 'index'])->whereNumber('project');
Route::post('projects/{project}/vendors', [ProjectVendorController::class, 'store'])->whereNumber('project');
Route::patch('projects/{project}/vendors/{link}', [ProjectVendorController::class, 'update'])->whereNumber(['project', 'link']);
Route::delete('projects/{project}/vendors/{link}', [ProjectVendorController::class, 'destroy'])->whereNumber(['project', 'link']);

Route::prefix('vendor-bills')->controller(VendorBillController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('options', 'options');
    Route::get('{bill}', 'show')->whereNumber('bill');
    Route::patch('{bill}', 'update')->whereNumber('bill');
    Route::post('{bill}/transition', 'transition')->whereNumber('bill');
    Route::post('{bill}/payments', 'pay')->whereNumber('bill');
    Route::delete('{bill}/payments/{payment}', 'destroyPayment')->whereNumber(['bill', 'payment']);
    Route::post('{bill}/expense', 'recordExpense')->whereNumber('bill');
    Route::delete('{bill}', 'destroy')->whereNumber('bill');
});
Route::prefix('vendor-quotes')->controller(VendorQuoteController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('{quote}', 'show')->whereNumber('quote');
    Route::patch('{quote}', 'update')->whereNumber('quote');
    Route::post('{quote}/transition', 'transition')->whereNumber('quote');
    Route::post('{quote}/order', 'makeOrder')->whereNumber('quote');
    Route::delete('{quote}', 'destroy')->whereNumber('quote');
});

Route::get('purchasing-items', [PurchasingItemController::class, 'index']);
Route::post('purchasing-items', [PurchasingItemController::class, 'store']);
Route::patch('purchasing-items/{item}', [PurchasingItemController::class, 'update'])->whereNumber('item');
Route::delete('purchasing-items/{item}', [PurchasingItemController::class, 'destroy'])->whereNumber('item');
