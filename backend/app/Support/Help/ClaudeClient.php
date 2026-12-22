<?php

namespace App\Support\Help;

use Anthropic\Client;
use App\Support\Integrations\Integrations;

/** Makes the Claude API client from the key saved on the Add-ons page (or the server .env). Tests swap it for a stand-in. */
class ClaudeClient
{
    public function make(float $timeout): Client
    {
        return new Client(
            apiKey: (string) Integrations::value('services.anthropic.api_key'),
            baseUrl: rtrim((string) config('services.anthropic.api_base'), '/'),
            // The page is waiting: one quick answer or none, so no retries.
            requestOptions: ['timeout' => $timeout, 'streamIdleTimeout' => $timeout, 'maxRetries' => 0],
            openTelemetry: false,
        );
    }
}
