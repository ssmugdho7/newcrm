<?php

use App\Http\Controllers\Api\V1\HostingController;
use App\Http\Middleware\RequireHostingAdministrator;
use Illuminate\Support\Facades\Route;

Route::prefix('hosting')
    ->middleware([RequireHostingAdministrator::class, 'throttle:40,1,hosting'])
    ->controller(HostingController::class)
    ->group(function (): void {
        Route::get('connection', 'connection');
        Route::put('connection', 'connect');
        Route::delete('connection', 'disconnect');
        Route::get('domains', 'domains');
        Route::get('mailboxes', 'mailboxes');
        Route::post('mailboxes', 'createMailbox');
        Route::patch('mailboxes/password', 'changePassword');
        Route::patch('mailboxes/quota', 'updateQuota');
        Route::delete('mailboxes', 'removeMailbox');
        Route::get('forwarders', 'forwarders');
        Route::post('forwarders', 'createForwarder');
        Route::delete('forwarders', 'removeForwarder');
    });
