<?php

namespace App\Http\Controllers\Api\V1;

use Anthropic\Core\Exceptions\APIStatusException;
use App\Http\Controllers\Controller;
use App\Support\Help\ClaudeClient;
use App\Support\Help\HelpAssistant;
use App\Support\Voice\VoiceAnswers;
use App\Support\Voice\VoiceBrain;
use App\Support\Voice\VoiceContacts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\Rule;
use Throwable;

/** Voice commands: the numbers behind spoken answers, and with a Claude key the sentences the browser's rules are not sure about. */
class VoiceController extends Controller
{
    /** Whether there is an AI to ask. */
    public function show(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        return response()->json(['data' => ['ai' => HelpAssistant::enabled()]]);
    }

    /** The numbers for a question like "how much came in this month?". The browser makes the sentence. */
    public function answers(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate([
            'about' => ['required', Rule::in(array_keys(VoiceAnswers::TOPICS))],
            'period' => ['nullable', 'string', 'regex:'.VoiceAnswers::PERIOD],
            'name' => [Rule::requiredIf($request->input('about') === 'contact' && ! $request->filled('id')), 'nullable', 'string', 'max:80'],
            'customer' => ['nullable', 'integer', 'min:1'],
            // Whoever they want to reach, once it is clear which one.
            'kind' => ['nullable', 'required_with:id', Rule::in(array_keys(VoiceContacts::KINDS))],
            'id' => ['nullable', 'integer', 'min:1'],
        ]);
        abort_unless(VoiceAnswers::allows($user, $input['about']), 403);

        return response()->json(['data' => VoiceAnswers::about($user, $input['about'], $input['period'] ?? null, $input['name'] ?? null,
            isset($input['customer']) ? (int) $input['customer'] : null, isset($input['id']) ? [$input['kind'], (int) $input['id']] : null)]);
    }

    /** What was meant, as steps for the browser; null when the rules have to manage alone. Nothing is stored. */
    public function think(Request $request, ClaudeClient $claude): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $question = $request->validate([
            'said' => 'required|array|list|min:1|max:5', 'said.*' => 'required|string|max:400',
            'lang' => 'required|in:en,es',
            'pages' => 'required|array|list|max:150', 'pages.*' => 'required|array:id,name,filters,search',
            'pages.*.id' => 'required|string|max:80', 'pages.*.name' => 'required|string|max:120', 'pages.*.search' => 'required|boolean',
            'pages.*.filters' => 'present|array|list|max:40', 'pages.*.filters.*' => 'required|string|max:40',
            'records' => 'present|array|list|max:60', 'records.*' => 'required|array:id,name', 'records.*.id' => 'required|string|max:80', 'records.*.name' => 'required|string|max:120',
            'here' => 'required|array:page,boxes,buttons', 'here.page' => 'present|nullable|string|max:80',
            'here.boxes' => 'present|array|list|max:60', 'here.boxes.*' => 'required|string|max:60',
            'here.buttons' => 'present|array|list|max:50', 'here.buttons.*' => 'required|string|max:60',
            'before' => 'present|nullable|string|max:300', 'today' => 'required|string|max:40',
        ]);
        $none = response()->json(['data' => null]);
        if (! HelpAssistant::enabled() || ! $this->withinDailyLimit((int) $request->user()->id)) {
            return $none;
        }
        try {
            $plan = VoiceBrain::think($claude->make(VoiceBrain::TIMEOUT), HelpAssistant::model(), $question);
        } catch (Throwable $error) {
            // Never the message: it can quote what was said.
            Log::warning('Voice AI request failed', ['error' => $error::class, 'status' => $error instanceof APIStatusException ? $error->status : null]);

            return $none;
        }

        return response()->json(['data' => $plan]);
    }

    /** Keeps a busy day or a stuck microphone from running up a bill. */
    private function withinDailyLimit(int $user): bool
    {
        $day = now()->toDateString();
        $limits = ["voice-ai:$day:$user" => (int) config('services.anthropic.voice_daily_per_person'), "voice-ai:$day" => (int) config('services.anthropic.voice_daily_total')];
        foreach ($limits as $key => $limit) {
            if (RateLimiter::tooManyAttempts($key, $limit)) {
                return false;
            }
        }
        foreach (array_keys($limits) as $key) {
            RateLimiter::hit($key, 86400);
        }

        return true;
    }
}
