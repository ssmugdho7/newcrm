<?php

use App\Http\Controllers\Api\V1\AgreementCommentController;
use App\Http\Controllers\Api\V1\AgreementController;
use App\Http\Controllers\Api\V1\AppearanceController;
use App\Http\Controllers\Api\V1\BookingController;
use App\Http\Controllers\Api\V1\ContentImageController;
use App\Http\Controllers\Api\V1\FacebookLeadWebhookController;
use App\Http\Controllers\Api\V1\IntegrationController;
use App\Http\Controllers\Api\V1\JobApplicationController;
use App\Http\Controllers\Api\V1\LeadFormController;
use App\Http\Controllers\Api\V1\MediaLibraryController;
use App\Http\Controllers\Api\V1\OnlinePaymentController;
use App\Http\Controllers\Api\V1\PublicKnowledgeBaseController;
use App\Http\Controllers\Api\V1\PurchaseOrderLinkController;
use App\Http\Controllers\Api\V1\RecordViewController;
use App\Http\Controllers\Api\V1\SalesDocumentController;
use App\Http\Controllers\Api\V1\StoreController;
use App\Http\Controllers\Api\V1\TwilioWebhookController;
use App\Http\Controllers\Api\V1\VendorApplicationController;
use App\Http\Controllers\Api\V1\VendorContractController;
use App\Http\Controllers\Api\V1\VendorPortalController;
use Illuminate\Support\Facades\Route;

Route::get('public/appearance', [AppearanceController::class, 'published']);
// The Google OAuth client ID (public by nature) when Sign in with Google is set up, so the sign-in page can offer it.
Route::get('public/google-sign-in', [IntegrationController::class, 'googleSignIn'])->middleware('throttle:120,1');
Route::get('public/appearance/media/{id}', [AppearanceController::class, 'image'])->whereUuid('id');

// Customer document links from emails (also the legacy CRM's /invoice/{id}/{hash} links).
Route::get('public/documents/{kind}/{document}/{hash}', [SalesDocumentController::class, 'publicShow'])
    ->whereIn('kind', ['invoice', 'estimate'])->whereNumber('document')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:60,1', 'cache.headers:private;no_store'])->name('public.documents.show');

Route::get('public/documents/{kind}/{document}/{hash}/pdf', [SalesDocumentController::class, 'publicPdf'])
    ->whereIn('kind', ['invoice', 'estimate'])->whereNumber('document')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:20,1', 'cache.headers:private;no_store'])->name('public.documents.pdf');

Route::post('public/documents/estimate/{document}/{hash}/answer', [SalesDocumentController::class, 'publicAnswer'])
    ->whereNumber('document')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:10,1,public-estimate-answer', 'cache.headers:private;no_store'])->name('public.documents.answer');

// The page behind a customer link reports that it was opened.
Route::post('public/record-views/{kind}/{record}/{hash}', [RecordViewController::class, 'publicStore'])
    ->whereIn('kind', ['invoice', 'estimate', 'contract', 'proposal'])->whereNumber('record')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:60,1,public-record-views', 'cache.headers:private;no_store']);

// Paying an invoice by card from its customer link, and Square's signed event notifications.
Route::get('public/documents/invoice/{document}/{hash}/payment', [OnlinePaymentController::class, 'publicShow'])
    ->whereNumber('document')->where('hash', '[A-Za-z0-9]{8,64}')->middleware(['throttle:60,1', 'cache.headers:private;no_store']);
Route::post('public/documents/invoice/{document}/{hash}/payment', [OnlinePaymentController::class, 'publicPay'])
    ->whereNumber('document')->where('hash', '[A-Za-z0-9]{8,64}')->middleware(['throttle:6,1', 'cache.headers:private;no_store']);
Route::post('public/webhooks/square', [OnlinePaymentController::class, 'webhook'])->middleware('throttle:120,1');
Route::prefix('public/webhooks/twilio')->controller(TwilioWebhookController::class)->middleware('throttle:240,1,twilio')->group(function (): void {
    Route::post('sms', 'sms');
    Route::post('sms/status', 'smsStatus');
    Route::post('voice/incoming', 'incoming');
    Route::post('voice/browser', 'browser');
    Route::post('voice/browser-answer', 'browserAnswer');
    Route::post('voice/after', 'after');
    Route::post('voice/recording', 'recording');
    Route::post('voice/connect', 'connect');
    Route::post('voice/dialed', 'dialed');
    Route::post('voice/status', 'status');
    Route::post('voice/done', 'done');
});
Route::get('public/webhooks/facebook-leads', [FacebookLeadWebhookController::class, 'verify'])->middleware('throttle:30,1,facebook-verify');
Route::post('public/webhooks/facebook-leads', [FacebookLeadWebhookController::class, 'receive'])->middleware('throttle:240,1,facebook-leads');

// Contract and proposal links (also the legacy CRM's /contract/{id}/{hash} and /proposal/{id}/{hash}).
Route::get('public/agreements/{kind}/{agreement}/{hash}', [AgreementController::class, 'publicShow'])
    ->whereIn('kind', ['contract', 'proposal'])->whereNumber('agreement')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:60,1', 'cache.headers:private;no_store'])->name('public.agreements.show');
Route::get('public/agreements/{kind}/{agreement}/{hash}/pdf', [AgreementController::class, 'publicPdf'])
    ->whereIn('kind', ['contract', 'proposal'])->whereNumber('agreement')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:20,1,public-agreement-pdf', 'cache.headers:private;no_store']);
// The attachments shown with the text, such as an exhibit.
Route::get('public/agreements/{kind}/{agreement}/{hash}/files/{file}', [AgreementController::class, 'publicFile'])
    ->whereIn('kind', ['contract', 'proposal'])->whereNumber(['agreement', 'file'])->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:30,1,public-agreement-files', 'cache.headers:private;no_store']);
Route::post('public/agreements/{kind}/{agreement}/{hash}/answer', [AgreementController::class, 'publicAnswer'])
    ->whereIn('kind', ['contract', 'proposal'])->whereNumber('agreement')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:10,1', 'cache.headers:private;no_store'])->name('public.agreements.answer');

Route::get('public/agreements/{kind}/{agreement}/{hash}/comments', [AgreementCommentController::class, 'publicIndex'])
    ->whereIn('kind', ['contract', 'proposal'])->whereNumber('agreement')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:60,1', 'cache.headers:private;no_store']);
Route::post('public/agreements/{kind}/{agreement}/{hash}/comments', [AgreementCommentController::class, 'publicStore'])
    ->whereIn('kind', ['contract', 'proposal'])->whereNumber('agreement')->where('hash', '[A-Za-z0-9]{8,64}')
    ->middleware(['throttle:10,1,public-agreement-comments', 'cache.headers:private;no_store']);

// Subcontract links sent to subcontractors.
Route::get('public/vendor-contracts/{contract}/{hash}', [VendorContractController::class, 'publicShow'])
    ->whereNumber('contract')->where('hash', '[A-Za-z0-9]{40}')->middleware(['throttle:60,1', 'cache.headers:private;no_store']);
Route::post('public/vendor-contracts/{contract}/{hash}/answer', [VendorContractController::class, 'publicAnswer'])
    ->whereNumber('contract')->where('hash', '[A-Za-z0-9]{40}')->middleware(['throttle:10,1', 'cache.headers:private;no_store']);

// The subcontractor application form (also embeddable on the company website).
// The online store catalog (404 while the add-on is off).
Route::get('public/store', [StoreController::class, 'catalog'])->middleware(['throttle:120,1']);
Route::get('public/store/products/{product}/image', [StoreController::class, 'image'])->whereNumber('product')->middleware(['throttle:600,1']);
// The public job application (also at the legacy /recruitment/forms/application).
Route::get('public/job-application', [JobApplicationController::class, 'publicShow'])->middleware(['throttle:60,1']);
Route::post('public/job-application', [JobApplicationController::class, 'publicSubmit'])->middleware(['throttle:crm-job-application', 'cache.headers:private;no_store']);
Route::get('public/vendor-application', [VendorApplicationController::class, 'publicShow'])->middleware(['throttle:60,1']);
Route::post('public/vendor-application', [VendorApplicationController::class, 'publicSubmit'])->middleware(['throttle:crm-vendor-application', 'cache.headers:private;no_store']);

// A vendor's private portal link.
Route::get('public/vendor-portal/{vendor}/{hash}', [VendorPortalController::class, 'publicShow'])
    ->whereNumber('vendor')->where('hash', '[A-Za-z0-9]{40}')->middleware(['throttle:60,1', 'cache.headers:private;no_store']);
Route::post('public/vendor-portal/{vendor}/{hash}/files', [VendorPortalController::class, 'publicUpload'])
    ->whereNumber('vendor')->where('hash', '[A-Za-z0-9]{40}')->middleware(['throttle:10,1', 'cache.headers:private;no_store']);

// Purchase order links emailed to vendors.
Route::get('public/purchase-orders/{order}/{hash}', [PurchaseOrderLinkController::class, 'publicShow'])
    ->whereNumber('order')->where('hash', '[A-Za-z0-9]{40}')->middleware(['throttle:60,1', 'cache.headers:private;no_store']);
Route::post('public/purchase-orders/{order}/{hash}/confirm', [PurchaseOrderLinkController::class, 'publicConfirm'])
    ->whereNumber('order')->where('hash', '[A-Za-z0-9]{40}')->middleware(['throttle:10,1', 'cache.headers:private;no_store']);

// Web-to-lead forms (also the legacy CRM's /forms/wtl/{key} links, when the form was imported).
Route::get('public/lead-forms/{key}', [LeadFormController::class, 'publicShow'])
    ->where('key', '[A-Za-z0-9]{8,64}')->middleware(['throttle:60,1'])->name('public.lead-forms.show');
Route::post('public/lead-forms/{key}', [LeadFormController::class, 'publicSubmit'])
    ->where('key', '[A-Za-z0-9]{8,64}')->middleware(['throttle:crm-lead-form', 'cache.headers:private;no_store'])->name('public.lead-forms.submit');

// The public knowledge base (also the legacy CRM's /knowledge-base pages, which needed no sign-in).
Route::get('public/knowledge-base', [PublicKnowledgeBaseController::class, 'index'])->middleware('throttle:120,1');
Route::get('public/knowledge-base/articles/{slug}', [PublicKnowledgeBaseController::class, 'show'])
    ->where('slug', '[A-Za-z0-9-]{1,191}')->middleware('throttle:120,1');

Route::get('public/content-images/{hash}', [ContentImageController::class, 'show'])->where('hash', '[A-Za-z0-9]{40}')->middleware('throttle:600,1,content-images');

// Files in public media library folders, by their random key (/media/{key}/{name} on the site).
Route::get('public/media/{key}', [MediaLibraryController::class, 'publicShow'])->where('key', '[A-Za-z0-9]{40}')->middleware('throttle:300,1,public-media');

// The public booking page (legacy Appointly) and each booking's private link.
Route::get('public/booking', [BookingController::class, 'publicShow'])->middleware(['throttle:60,1']);
Route::get('public/booking/availability', [BookingController::class, 'publicAvailability'])->middleware(['throttle:60,1']);
Route::post('public/booking', [BookingController::class, 'publicBook'])->middleware(['throttle:crm-booking', 'cache.headers:private;no_store']);
Route::get('public/bookings/{key}', [BookingController::class, 'publicBooking'])
    ->where('key', '[A-Za-z0-9]{32,64}')->middleware(['throttle:60,1', 'cache.headers:private;no_store']);
Route::post('public/bookings/{key}/cancel', [BookingController::class, 'publicCancel'])
    ->where('key', '[A-Za-z0-9]{32,64}')->middleware(['throttle:10,1', 'cache.headers:private;no_store']);
