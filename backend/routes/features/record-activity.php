<?php

use App\Http\Controllers\Api\V1\RecordActivityController;
use Illuminate\Support\Facades\Route;

// History of leads and sales documents (read only).
Route::get('record-activity', [RecordActivityController::class, 'index']);
