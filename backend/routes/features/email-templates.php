<?php

use App\Http\Controllers\Api\V1\EmailTemplateController;
use Illuminate\Support\Facades\Route;

// Wording of customer emails: administrators only.
Route::prefix('email-templates')->controller(EmailTemplateController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::get('{key}', 'show');
    Route::put('{key}', 'update');
    Route::delete('{key}', 'destroy');
    Route::post('{key}/preview', 'preview');
});
