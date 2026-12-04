<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\DirectoryController;
use App\Http\Controllers\Api\V1\LeadController;
use App\Http\Controllers\Api\V1\ProjectController;
use App\Http\Controllers\Api\V1\TrashController;
use App\Http\Middleware\EnsurePortalContactActive;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    require __DIR__.'/features/public-appearance.php';

    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:crm-login');

    Route::middleware(['auth:sanctum', EnsurePortalContactActive::class, 'cache.headers:private;no_store'])->group(function (): void {
        Route::get('auth/me', [AuthController::class, 'me']);
        Route::post('auth/logout', [AuthController::class, 'logout']);

        Route::get('dashboard', DashboardController::class);
        Route::get('staff', DirectoryController::class);
        Route::get('leads', [LeadController::class, 'index']);
        Route::post('leads', [LeadController::class, 'store']);
        Route::patch('leads/{lead}', [LeadController::class, 'update'])->whereNumber('lead');

        Route::delete('leads/{lead}', [LeadController::class, 'destroy'])->whereNumber('lead');
        Route::get('trash', [TrashController::class, 'index']);
        Route::post('trash/{type}/{id}/restore', [TrashController::class, 'restore'])->whereNumber('id');

        require __DIR__.'/features/addons.php';
        require __DIR__.'/features/appearance.php';
        require __DIR__.'/features/hosting.php';
        require __DIR__.'/features/customers.php';
        require __DIR__.'/features/projects-tasks.php';
        require __DIR__.'/features/support.php';
        require __DIR__.'/features/files.php';
        require __DIR__.'/features/sales.php';

        Route::get('portal/projects', [ProjectController::class, 'index']);
    });
});
