<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CustomerSignupController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\DirectoryController;
use App\Http\Controllers\Api\V1\GoogleSignInController;
use App\Http\Controllers\Api\V1\LeadCatalogController;
use App\Http\Controllers\Api\V1\LeadController;
use App\Http\Controllers\Api\V1\LeadFormController;
use App\Http\Controllers\Api\V1\LeadImportController;
use App\Http\Controllers\Api\V1\LeadWorkspaceController;
use App\Http\Controllers\Api\V1\NoteController;
use App\Http\Controllers\Api\V1\ProjectController;
use App\Http\Controllers\Api\V1\StaffMemberController;
use App\Http\Controllers\Api\V1\TogetherController;
use App\Http\Controllers\Api\V1\TrashController;
use App\Http\Controllers\Api\V1\TwoFactorController;
use App\Http\Middleware\EnsureAccountActive;
use App\Http\Middleware\SpeakTheReadersLanguage;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    // Several reads in one request. Each of them goes through the checks of its own route.
    Route::get('together', [TogetherController::class, 'read'])->middleware('cache.headers:private;no_store');
    require __DIR__.'/features/public-appearance.php';
    require __DIR__.'/features/solar-public.php';
    // A note somebody shared by its private link.
    Route::get('public/notes/{token}', [NoteController::class, 'shared'])->where('token', '[a-f0-9]{48}')->middleware(['throttle:60,1', 'cache.headers:private;no_store']);

    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:crm-login');
    Route::post('auth/two-factor-challenge', [AuthController::class, 'twoFactorChallenge'])->middleware('throttle:crm-two-factor');
    // Back to the password. The browser's waiting sign-in is a cookie (BrowserSession).
    Route::delete('auth/two-factor-challenge', fn () => response()->noContent())->middleware('throttle:60,1');
    Route::post('auth/google', GoogleSignInController::class)->middleware('throttle:crm-two-factor');
    Route::post('auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:crm-password');
    Route::post('auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:crm-password');
    Route::get('public/customer-signup', [CustomerSignupController::class, 'show'])->middleware('throttle:120,1');
    Route::post('auth/register', [CustomerSignupController::class, 'store'])->middleware('throttle:crm-signup');

    Route::middleware(['auth:sanctum', EnsureAccountActive::class, SpeakTheReadersLanguage::class, 'cache.headers:private;no_store'])->group(function (): void {
        Route::put('page-reads', [TogetherController::class, 'learn']);
        Route::get('auth/me', [AuthController::class, 'me']);
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::patch('auth/profile', [AuthController::class, 'updateProfile']);
        Route::put('auth/password', [AuthController::class, 'updatePassword'])->middleware('throttle:crm-password');
        Route::post('auth/two-factor', [TwoFactorController::class, 'store'])->middleware('throttle:crm-password');
        Route::post('auth/two-factor/confirm', [TwoFactorController::class, 'confirm'])->middleware('throttle:crm-two-factor');
        Route::post('auth/two-factor/recovery-codes', [TwoFactorController::class, 'recoveryCodes'])->middleware('throttle:crm-password');
        Route::delete('auth/two-factor', [TwoFactorController::class, 'destroy'])->middleware('throttle:crm-password');

        Route::get('staff-members', [StaffMemberController::class, 'index']);
        Route::post('staff-members', [StaffMemberController::class, 'store']);
        Route::patch('staff-members/{member}', [StaffMemberController::class, 'update'])->whereNumber('member');
        Route::post('staff-members/{member}/invite', [StaffMemberController::class, 'resendInvite'])->whereNumber('member');
        Route::delete('staff-members/{member}/two-factor', [TwoFactorController::class, 'reset'])->whereNumber('member');

        Route::get('dashboard', DashboardController::class);
        Route::put('dashboard/layout', [DashboardController::class, 'saveLayout']);
        Route::put('dashboard/clocks', [DashboardController::class, 'saveClocks']);
        Route::get('staff', DirectoryController::class);
        Route::get('leads', [LeadController::class, 'index']);
        Route::post('leads', [LeadController::class, 'store']);
        Route::post('leads/import', [LeadImportController::class, 'store']);
        Route::get('leads/summary', [LeadWorkspaceController::class, 'summary']);
        Route::get('leads/export', [LeadWorkspaceController::class, 'export']);
        Route::post('leads/bulk', [LeadWorkspaceController::class, 'bulk']);
        Route::post('leads/{lead}/activity', [LeadWorkspaceController::class, 'activity'])->whereNumber('lead');
        Route::patch('lead-notes/{note}', [LeadController::class, 'updateNote'])->whereNumber('note');
        Route::delete('lead-notes/{note}', [LeadController::class, 'deleteNote'])->whereNumber('note');
        Route::get('leads/{lead}', [LeadController::class, 'show'])->whereNumber('lead');
        Route::patch('leads/{lead}', [LeadController::class, 'update'])->whereNumber('lead');

        Route::delete('leads/{lead}', [LeadController::class, 'destroy'])->whereNumber('lead');
        Route::get('leads/{lead}/notes', [LeadController::class, 'notes'])->whereNumber('lead');
        Route::post('leads/{lead}/notes', [LeadController::class, 'addNote'])->whereNumber('lead');
        Route::get('lead-catalog', [LeadCatalogController::class, 'index']);
        Route::post('lead-statuses', [LeadCatalogController::class, 'storeStatus']);
        Route::patch('lead-statuses/{status}', [LeadCatalogController::class, 'updateStatus'])->whereNumber('status');
        Route::delete('lead-statuses/{status}', [LeadCatalogController::class, 'destroyStatus'])->whereNumber('status');
        Route::post('lead-sources', [LeadCatalogController::class, 'storeSource']);
        Route::patch('lead-sources/{source}', [LeadCatalogController::class, 'updateSource'])->whereNumber('source');
        Route::delete('lead-sources/{source}', [LeadCatalogController::class, 'destroySource'])->whereNumber('source');
        Route::get('lead-forms', [LeadFormController::class, 'index']);
        Route::post('lead-forms', [LeadFormController::class, 'store']);
        Route::patch('lead-forms/{form}', [LeadFormController::class, 'update'])->whereNumber('form');
        Route::delete('lead-forms/{form}', [LeadFormController::class, 'destroy'])->whereNumber('form');
        Route::get('trash', [TrashController::class, 'index']);
        Route::post('trash/{type}/{id}/restore', [TrashController::class, 'restore'])->whereNumber('id');

        require __DIR__.'/features/addons.php';
        require __DIR__.'/features/integrations.php';
        require __DIR__.'/features/appearance.php';
        require __DIR__.'/features/hosting.php';
        require __DIR__.'/features/customers.php';
        require __DIR__.'/features/custom-fields.php';
        require __DIR__.'/features/record-tags.php';
        require __DIR__.'/features/record-activity.php';
        require __DIR__.'/features/email-templates.php';
        require __DIR__.'/features/projects-tasks.php';
        require __DIR__.'/features/support.php';
        require __DIR__.'/features/files.php';
        require __DIR__.'/features/sales.php';
        require __DIR__.'/features/agreements.php';
        require __DIR__.'/features/agreement-templates.php';
        require __DIR__.'/features/purchasing.php';
        require __DIR__.'/features/project-field.php';
        require __DIR__.'/features/project-permits.php';
        require __DIR__.'/features/team.php';
        require __DIR__.'/features/time-off.php';
        require __DIR__.'/features/finance.php';
        require __DIR__.'/features/announcements.php';
        require __DIR__.'/features/knowledge-base.php';
        require __DIR__.'/features/training.php';
        require __DIR__.'/features/chat.php';
        require __DIR__.'/features/task-work.php';
        require __DIR__.'/features/follow-up.php';
        require __DIR__.'/features/notes.php';
        require __DIR__.'/features/media-library.php';
        require __DIR__.'/features/accounting.php';
        require __DIR__.'/features/phone.php';
        require __DIR__.'/features/telegram.php';
        require __DIR__.'/features/alarms.php';
        require __DIR__.'/features/solar.php';
        require __DIR__.'/features/help.php';
        require __DIR__.'/features/voice.php';

        Route::get('portal/projects', [ProjectController::class, 'index']);
    });
});
