<?php

use App\Http\Controllers\Browser\FileController;
use App\Http\Controllers\Browser\GoogleController;
use App\Http\Controllers\Browser\PageController;
use Illuminate\Support\Facades\Route;

/*
 * Everything a browser opens outside /api. The files of the screens (/frontend/...) are sent by the web server itself.
 */

// Files: the address on this site, and where the API has it. "id", "file" and the like go along, as does what stands behind the question mark.
$files = [
    'pdf' => [
        'document-pdf/staff/{id}' => 'sales/documents/{id}/pdf',
        'document-pdf/portal/{id}' => 'portal/documents/{id}/pdf',
        'document-pdf/receipt/{id}' => 'sales/payments/{id}/pdf',
        'document-pdf/link/{document}/{id}/{hash}' => 'public/documents/{document}/{id}/{hash}/pdf',
        'agreement-pdf/staff/{id}' => 'agreements/{id}/pdf',
        'agreement-pdf/portal/{id}' => 'portal/agreements/{id}/pdf',
        'agreement-pdf/link/{agreement}/{id}/{hash}' => 'public/agreements/{agreement}/{id}/{hash}/pdf',
        'statement-pdf/{id}' => 'customers/{id}/statement/pdf',
        'project-closeout/{id}' => 'projects/{id}/closeout-pdf',
    ],
    'list' => [
        'accounting-export/{name}' => 'accounting/export/{name}',
        'accounting-report/{name}' => 'accounting/reports/{name}/csv',
        'contact-export' => 'contacts/export',
        'contract-export' => 'contracts/export',
        'customer-export' => 'customers/export',
        'expense-export' => 'expenses/export',
        'lead-export' => 'leads/export',
        'note-export' => 'notes/export',
        'payment-export' => 'sales/payments/export',
        'project-export' => 'projects/export',
        'proposal-export' => 'proposals/export',
        'sales-export' => 'sales/documents/export',
        'task-export' => 'tasks/export',
        'team-export' => 'team/export',
        'ticket-export' => 'support/tickets/export',
    ],
    'file' => [
        'agreement-file/link/{agreement}/{id}/{hash}/{file}' => 'public/agreements/{agreement}/{id}/{hash}/files/{file}',
        'agreement-file/portal/{id}/{file}' => 'portal/agreements/{id}/files/{file}',
        'applicant-file/{id}/{file}' => 'job-applications/{id}/files/{file}',
        'file-download/{id}' => 'files/{id}/download',
        'project-file/{id}/{file}' => 'projects/{id}/files/{file}',
        'record-file/{name}/{id}/{file}' => 'records/{name}/{id}/files/{file}',
        'support-attachment/{id}/{file}' => 'support/tickets/{id}/attachments/{file}',
        'vendor-file/{id}/{file}' => 'vendors/{id}/files/{file}',
    ],
    'media' => ['media-file/{id}' => 'media/files/{id}/download'],
    'sound' => ['alarm-audio/{id}' => 'alarms/{id}/audio', 'phone-recording/{id}' => 'phone/calls/{id}/recording'],
];
$parts = [
    'id' => '\d{1,15}', 'file' => '\d{1,15}', 'hash' => '[A-Za-z0-9]{8,64}', 'key' => '[A-Za-z0-9]{40}', 'name' => '[a-z][a-z_-]{1,40}',
    'document' => 'invoice|estimate', 'agreement' => 'contract|proposal', 'uuid' => '[0-9a-fA-F-]{36}', 'any' => '.*',
];

Route::where($parts)->group(function () use ($files): void {
    foreach ($files as $kind => $addresses) {
        foreach ($addresses as $address => $from) {
            Route::get($address, FileController::class)->defaults('from', $from)->defaults('kind', $kind);
        }
    }
    // The link of a file in a public media folder. The key is the only secret; the name is for people.
    Route::get('media/{key}/{any}', FileController::class)->defaults('from', 'public/media/{key}')->defaults('kind', 'media')->defaults('keep', 'everybody');
    // Visitors see pictures of products for sale; signed-in staff also those of hidden ones.
    Route::get('store-image/{id}', FileController::class)->defaults('from', 'public/store/products/{id}/image')->defaults('kind', 'picture')
        ->defaults('keep', 'everybody')->defaults('orElse', 'store/products/{id}/image');
    Route::get('project-photo/staff/{id}/{file}', FileController::class)->defaults('from', 'projects/{id}/photos/{file}')->defaults('kind', 'picture')->defaults('keep', 'minutes');
    Route::get('project-photo/portal/{id}/{file}', FileController::class)->defaults('from', 'portal/projects/{id}/photos/{file}')->defaults('kind', 'picture')->defaults('keep', 'minutes');
    Route::get('chat-file/{id}', FileController::class)->defaults('from', 'chat/messages/{id}/file')->defaults('kind', 'picture')->defaults('keep', 'minutes');
    Route::get('appearance-media/{uuid}', FileController::class)->defaults('from', 'public/appearance/media/{uuid}')->defaults('kind', 'picture')->defaults('keep', 'day');
    Route::get('content-images/{key}', FileController::class)->defaults('from', 'public/content-images/{key}')->defaults('kind', 'picture')->defaults('keep', 'always');

    Route::get('auth/google/start', [GoogleController::class, 'start'])->middleware('throttle:60,1');
    Route::get('auth/google/callback', [GoogleController::class, 'callback'])->middleware('throttle:60,1');
    Route::get('portal-visit/end', [PageController::class, 'endPortalVisit']);

    // Addresses of the old CRM, from emails, bookmarks and other websites.
    foreach ([
        'book' => '/forms/booking', 'booking-link' => '/forms/booking', 'smart-choice-booking' => '/forms/booking', 'book-appointment' => '/forms/booking',
        'schedule-appointment' => '/forms/booking', 'appointments' => '/forms/booking', 'appointly/public-booking' => '/forms/booking',
        'appointly/appointments' => '/forms/booking', 'appointly/book-appointment' => '/forms/booking',
        'appointly/appointment/{old}' => '/booking/{old}',
        'solar_pro/estimate' => '/forms/solar', 'solar_pro/portal/{old}' => '/solar/report/{old}', 'solar_pro/proposal/{old}' => '/solar/proposal/{old}',
        'recruitment/forms/application' => '/forms/job-application',
        'products/client' => '/store', 'products/client/{any}' => '/store',
        // Records have new numbers here, so the old ones open the list.
        'admin/contracts/contract' => '/admin/contracts/new', 'admin/contracts/contract/{id}' => '/admin/contracts',
        'admin/proposals/proposal' => '/admin/proposals/new', 'admin/proposals/proposal/{id}' => '/admin/proposals', 'admin/proposals/list_proposals/{id}' => '/admin/proposals',
        'authentication/register' => '/register',
    ] as $old => $new) {
        Route::get($old, [PageController::class, 'moved'])->defaults('to', $new);
    }

    // Every other address is a screen. One the CRM doesn't have shows "not found".
    Route::get('{any?}', [PageController::class, 'show'])->where('any', '(?!api/|frontend/|\.well-known/).*');
});
