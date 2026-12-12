<?php

use App\Http\Controllers\Api\V1\RecordActivityController;
use App\Http\Controllers\Api\V1\RecordTagController;
use Illuminate\Support\Facades\Route;

Route::get('record-tags', [RecordTagController::class, 'index']);
Route::get('record-tags/record', [RecordTagController::class, 'show']);
Route::put('record-tags/record', [RecordTagController::class, 'update'])->middleware('throttle:60,1');

