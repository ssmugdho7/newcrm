<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Support\Help\HelpAssistant;
use App\Support\Help\HelpGuide;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** The Help button on staff pages: how-to questions about the CRM itself. Every staff member may ask; customers may not. */
class HelpController extends Controller
{
    /** Suggested on the overview, and where a page has fewer than four guides of its own. */
    private const EVERYDAY = ['Add a lead', 'Create a task on a project', 'Create and send an estimate or invoice', 'Invite a staff member and choose what they can open',
        'Track your time', 'Book an appointment', 'Answer a support ticket', 'Find your way around the CRM'];

    /** Whether Claude answers, and a few questions that fit the page and the person's account. */
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $user = $request->user();
        $locale = $user->preferredLocale() === 'es' ? 'es' : 'en';
        $allowed = fn (HelpGuide $guide): bool => $guide->allowedFor($user);
        $everyday = array_filter(HelpGuide::all($locale), fn (HelpGuide $guide): bool => in_array($guide->key, self::EVERYDAY, true));
        $guides = array_filter([...HelpGuide::forPage($this->page($request->query('page')), $locale), ...$everyday], $allowed);

        return response()->json(['data' => [
            'assistant' => HelpAssistant::enabled(),
            'suggestions' => array_slice(array_values(array_unique(array_map(fn (HelpGuide $guide): string => $guide->title, $guides))), 0, 4),
        ]]);
    }

    /** Answers in lines of JSON as the text is written, so the first words show at once. Nothing is stored. */
    public function ask(Request $request): StreamedResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'messages' => ['required', 'array', 'list', 'min:1', 'max:20'],
            'messages.*' => ['required', 'array:role,content'],
            'messages.*.role' => ['required', 'in:user,assistant'],
            'messages.*.content' => ['required', 'string', 'max:6000'],
            'page' => ['nullable', 'string', 'max:300'],
        ]);
        $messages = array_map(fn (array $message): array => ['role' => $message['role'], 'content' => $message['content']], $input['messages']);
        foreach ($messages as $index => $message) {
            abort_unless($message['role'] === ($index % 2 === 0 ? 'user' : 'assistant'), 422, 'The conversation is out of order. Start a new chat.');
        }
        $question = $messages[count($messages) - 1];
        abort_unless($question['role'] === 'user', 422, 'Ask a question first.');
        abort_if(mb_strlen($question['content']) > 1000, 422, 'Please keep the question under 1,000 characters.');
        $user = $request->user();
        $page = $this->page($input['page'] ?? null);

        return response()->stream(function () use ($user, $messages, $page): void {
            foreach (HelpAssistant::answer($user, $messages, $page) as $event) {
                echo json_encode($event, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE)."\n";
                if (! app()->runningUnitTests()) {
                    if (ob_get_level() > 0) {
                        ob_flush();
                    }
                    flush();
                }
            }
        }, 200, [
            'Content-Type' => 'application/x-ndjson',
            'Cache-Control' => 'private, no-store, no-transform',
            'X-Accel-Buffering' => 'no',
        ]);
    }

    /** The page's address without record numbers or anything else a person could have typed. */
    private function page(mixed $page): string
    {
        if (! is_string($page) || preg_match('#\A/admin(?:/[a-z0-9-]{1,40}){0,5}/?\z#', $page) !== 1) {
            return '/admin';
        }

        return rtrim((string) preg_replace('#/\d+(?=/|\z)#', '', $page), '/');
    }
}
