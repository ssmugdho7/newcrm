<?php

use App\Http\Controllers\Api\V1\HelpController;
use Illuminate\Support\Facades\Route;

// The Help button on staff pages. Its daily limits on paid answers are in App\Support\Help\HelpAssistant.
Route::middleware('module-open:assistant')->group(function (): void {
    Route::get('help', [HelpController::class, 'index']);
    Route::post('help/ask', [HelpController::class, 'ask'])->middleware('throttle:12,1,help-ask');
});
