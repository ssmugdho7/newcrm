<?php

use App\Http\Controllers\Api\V1\AddonController;
use App\Http\Controllers\Api\V1\ModuleLockController;
use App\Support\ModuleLock;
use Illuminate\Support\Facades\Route;

Route::prefix('addons')->controller(AddonController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::get('navigation', 'navigation');
    Route::get('workspace-notice', 'workspaceNotice');
    Route::get('quick-resources', 'quickResources');
    Route::post('{key}/install', 'install')->middleware('throttle:20,1,addon-install');
    Route::post('{key}/test-connection', 'testConnection')->middleware('throttle:20,1,addon-connection-test');
    Route::put('{key}/settings', 'configure');
    Route::delete('{key}', 'uninstall');
});

// The modules behind a code.
Route::prefix('module-locks')->controller(ModuleLockController::class)->group(function (): void {
    Route::get('/', 'index');
    Route::put('{module}', 'unlock')->whereIn('module', ModuleLock::MODULES)->middleware('throttle:20,1,module-unlock');
    Route::delete('{module}', 'lock')->whereIn('module', ModuleLock::MODULES);
});
