<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Support\Browser\PageReads;
use App\Support\Browser\ReadTogether;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class TogetherController extends Controller
{
    /** GET together?r[]=/leads?page=1&r[]=/staff: what a page needs, in one request. Every part checks access on its own. */
    public function read(Request $request): JsonResponse
    {
        $paths = $request->validate(['r' => ['required', 'array', 'list', 'max:'.ReadTogether::MOST], 'r.*' => ['required', 'string', 'max:4000']])['r'];
        // s: status, t: milliseconds (a slow one is asked for alone the next time), b: the answer itself
        $parts = array_map(fn (array $part): string => '{"s":'.$part['status'].',"t":'.$part['ms'].',"b":'.$part['json'].'}', ReadTogether::answer($request, $paths, $request->bearerToken()));

        return JsonResponse::fromJsonString('{"r":['.implode(',', $parts).']}');
    }

    /** PUT page-reads: what a page asked for, so that it comes along with the page the next time. */
    public function learn(Request $request): Response
    {
        $input = $request->validate([
            'page' => ['required', 'string', 'max:200', 'regex:#^/(admin|portal)(/[A-Za-z\#_-]+)*$#D'],
            'reads' => ['present', 'array', 'list', 'max:'.ReadTogether::MOST],
            'reads.*' => ['required', 'string', 'max:600', 'regex:#^/[a-z0-9][\x21-\x7e]*$#iD'],
        ]);
        PageReads::learn($request->user(), $input['page'], $input['reads']);

        return response()->noContent();
    }
}
