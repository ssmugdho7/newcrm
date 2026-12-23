<?php

use App\Http\Controllers\Api\V1\CustomerContactController;
use App\Http\Controllers\Api\V1\CustomerGroupController;
use App\Http\Controllers\Api\V1\CustomerImportController;
use App\Http\Controllers\Api\V1\CustomerManagementController;
use App\Http\Controllers\Api\V1\CustomerWorkspaceController;
use Illuminate\Support\Facades\Route;

Route::prefix('customers')->controller(CustomerWorkspaceController::class)->group(function (): void {
    Route::get('summary', 'summary');
    Route::get('export', 'export');
    Route::post('bulk', 'bulk');
    Route::get('{customer}/overview', 'overview')->whereNumber('customer');
    Route::put('{customer}/active', 'active')->whereNumber('customer');
    Route::delete('{customer}', 'destroy')->whereNumber('customer');
});
Route::post('customers/import', [CustomerImportController::class, 'store'])->middleware('throttle:12,1,customer-import');

Route::controller(CustomerContactController::class)->group(function (): void {
    Route::get('contacts', 'index');
    Route::get('contacts/export', 'export');
    Route::delete('customers/{customer}/contacts/{contact}', 'destroy')->whereNumber(['customer', 'contact']);
    Route::post('customers/{customer}/contacts/{contact}/invite', 'invite')->whereNumber(['customer', 'contact'])->middleware('throttle:12,1,contact-invite');
    Route::post('customers/{customer}/contacts/{contact}/visit', 'visit')->whereNumber(['customer', 'contact']);
});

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
