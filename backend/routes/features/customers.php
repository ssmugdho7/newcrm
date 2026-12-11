<?php

use App\Http\Controllers\Api\V1\CustomerGroupController;
use App\Http\Controllers\Api\V1\CustomerManagementController;
use Illuminate\Support\Facades\Route;

Route::prefix('customers')->controller(CustomerManagementController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('{customer}', 'show')->whereNumber('customer');
    Route::patch('{customer}', 'update')->whereNumber('customer');
    Route::get('{customer}/contacts', 'contacts')->whereNumber('customer');
    Route::post('{customer}/contacts', 'createContact')->whereNumber('customer');
    Route::get('{customer}/contacts/{contact}', 'contact')->whereNumber(['customer', 'contact']);
    Route::patch('{customer}/contacts/{contact}', 'updateContact')->whereNumber(['customer', 'contact']);
});

Route::controller(CustomerManagementController::class)->group(function (): void {
    Route::get('leads/{lead}/conversion', 'conversion')->whereNumber('lead');
    Route::post('leads/{lead}/conversion', 'convert')->whereNumber('lead');
});

Route::put('customers/{customer}/assignments', [CustomerManagementController::class, 'assignments'])->whereNumber('customer');
Route::get('customer-groups', [CustomerGroupController::class, 'index']);
Route::post('customer-groups', [CustomerGroupController::class, 'store']);
Route::put('customer-groups/{group}', [CustomerGroupController::class, 'update'])->whereNumber('group');
Route::delete('customer-groups/{group}', [CustomerGroupController::class, 'destroy'])->whereNumber('group');
