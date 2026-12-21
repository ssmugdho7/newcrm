<?php

use App\Http\Controllers\Api\V1\RecordActivityController;
use App\Http\Controllers\Api\V1\RecordViewController;
use App\Models\RecordView;
use Illuminate\Support\Facades\Route;

// History of leads and sales documents (read only).
Route::get('record-activity', [RecordActivityController::class, 'index']);
// When the customer opened a document: staff read it, the portal page reports it (links report in public-appearance.php).
Route::get('record-views', [RecordViewController::class, 'index']);
Route::post('portal/record-views/{kind}/{record}', [RecordViewController::class, 'portalStore'])
    ->whereIn('kind', RecordView::TYPES)->whereNumber('record')->middleware('throttle:60,1,record-views');
