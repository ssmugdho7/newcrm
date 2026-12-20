<?php

use App\Http\Controllers\Api\V1\IntegrationController;
use Illuminate\Support\Facades\Route;

// Keys for outside services on the Add-ons page. Administrators only (checked in the controller).
Route::prefix('integrations')->controller(IntegrationController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::put('{provider}', 'update')->middleware('throttle:20,1,integration-save');
    Route::post('{provider}/test', 'test')->middleware('throttle:10,1,integration-test');
    Route::delete('{provider}', 'destroy');
});
