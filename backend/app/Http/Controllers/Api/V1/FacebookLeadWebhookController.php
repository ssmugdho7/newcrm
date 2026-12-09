<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\ImportFacebookLead;
use App\Support\Leads\FacebookLeads;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Facebook lead ads webhook (legacy facebookleadsintegration). Facebook calls GET once to verify the
 * endpoint, then POSTs a signed "leadgen" change for each new lead; the lead itself is fetched from
 * the Graph API in a queued job, so the webhook answers quickly.
 */
class FacebookLeadWebhookController extends Controller
{
    public function verify(Request $request): Response
    {
        abort_unless(FacebookLeads::enabled(), 404);
        // PHP turns the dots in hub.mode and hub.verify_token into underscores.
        abort_unless($request->query('hub_mode') === 'subscribe' && FacebookLeads::validVerifyToken($request->query('hub_verify_token')), 403);
        $challenge = (string) $request->query('hub_challenge', '');
        abort_unless(preg_match('/^[A-Za-z0-9_-]{1,128}$/', $challenge) === 1, 400);

        return response($challenge, 200, ['Content-Type' => 'text/plain']);
    }

    public function receive(Request $request): Response
    {
        abort_unless(FacebookLeads::enabled(), 404);
        abort_unless(FacebookLeads::validSignature($request->getContent(), $request->header('x-hub-signature-256')), 403);
        $payload = json_decode($request->getContent(), true);
        if (is_array($payload) && ($payload['object'] ?? null) === 'page') {
            foreach (array_slice((array) ($payload['entry'] ?? []), 0, 50) as $entry) {
                foreach (array_slice((array) ($entry['changes'] ?? []), 0, 50) as $change) {
                    $value = $change['value'] ?? [];
                    $leadgen = (string) ($value['leadgen_id'] ?? '');
                    if (($change['field'] ?? null) === 'leadgen' && preg_match('/^\d{1,40}$/', $leadgen) === 1) {
                        ImportFacebookLead::dispatch($leadgen, isset($value['form_id']) ? (string) $value['form_id'] : null);
                    }
                }
            }
        }

        return response()->noContent();
    }
}
