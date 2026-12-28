<?php

namespace App\Http\Controllers\Browser;

use App\Http\Controllers\Controller;
use App\Support\Browser\PageShell;
use App\Support\Browser\SessionCookies;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** The addresses people open. */
class PageController extends Controller
{
    public function show(Request $request): Response
    {
        return PageShell::show($request);
    }

    /** An address of the old CRM. What stood behind the question mark goes along. */
    public function moved(Request $request): RedirectResponse
    {
        $to = preg_replace_callback('/\{(\w+)\}/', fn (array $match): string => rawurlencode((string) $request->route($match[1])), $request->route('to'));
        $query = $request->getQueryString();

        return redirect($to.($query === null ? '' : '?'.$query), 307);
    }

    /** Where an administrator's look at the portal ends: back on their own session, on the page they came from. */
    public function endPortalVisit(Request $request): RedirectResponse
    {
        $response = redirect('/', 303, ['Cache-Control' => 'private, no-store']);
        $response->setTargetUrl(url(SessionCookies::endVisit($request, $response)));

        return $response;
    }
}
