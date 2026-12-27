<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // Sign in with Google (OAuth 2.0 web client). Both empty disables it. The secret stays in the server .env.
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID', ''),
        'client_secret' => env('GOOGLE_CLIENT_SECRET', ''),
    ],

    // Online card payments. Off until the access token, application and location IDs are set.
    // Texting and calling. Off until the account SID, auth token and number are set.
    'twilio' => [
        'browser_enabled' => env('TWILIO_BROWSER_ENABLED', false),
        'api_key_sid' => env('TWILIO_API_KEY_SID', ''),
        'api_key_secret' => env('TWILIO_API_KEY_SECRET', ''),
        'application_sid' => env('TWILIO_APPLICATION_SID', ''),
        'account_sid' => env('TWILIO_ACCOUNT_SID', ''),
        'auth_token' => env('TWILIO_AUTH_TOKEN', ''),
        // The business number in E.164 form, for example +15551234567.
        'from' => env('TWILIO_FROM', ''),
        // Where Twilio reaches this API; signatures are checked against it. Defaults to APP_URL.
        'webhook_base' => env('TWILIO_WEBHOOK_BASE', rtrim((string) env('APP_URL', ''), '/').'/api/v1/public/webhooks/twilio'),
        'api_base' => env('TWILIO_API_BASE', 'https://api.twilio.com'),
    ],

    'telegram' => [
        // From @BotFather. Alerts stay off until it is set.
        'bot_token' => env('TELEGRAM_BOT_TOKEN', ''),
        'api_base' => env('TELEGRAM_API_BASE', 'https://api.telegram.org'),
    ],

    'google_solar' => [
        // Google Maps Platform key with the Solar API and Geocoding API turned on. Without it,
        // solar analyses use the quick estimate (kWh per panel per day) instead of roof data.
        'key' => env('GOOGLE_SOLAR_API_KEY', ''),
        // Optional separate key for the Geocoding API; the Solar key is used when blank.
        'geocoding_key' => env('GOOGLE_GEOCODING_API_KEY', ''),
        'solar_base' => env('GOOGLE_SOLAR_API_BASE', 'https://solar.googleapis.com'),
        'maps_base' => env('GOOGLE_MAPS_API_BASE', 'https://maps.googleapis.com'),
    ],

    'square' => [
        'environment' => env('SQUARE_ENVIRONMENT', 'sandbox'),
        'application_id' => env('SQUARE_APPLICATION_ID', ''),
        'location_id' => env('SQUARE_LOCATION_ID', ''),
        'access_token' => env('SQUARE_ACCESS_TOKEN', ''),
        'webhook_signature_key' => env('SQUARE_WEBHOOK_SIGNATURE_KEY', ''),
        'webhook_url' => env('SQUARE_WEBHOOK_URL', ''),
        'version' => env('SQUARE_VERSION', '2026-11-18'),
    ],

    // Bank feeds in Accounting. Off until the client ID and secret are set.
    'plaid' => [
        'environment' => env('PLAID_ENVIRONMENT', 'production'),
        'client_id' => env('PLAID_CLIENT_ID', ''),
        'secret' => env('PLAID_SECRET', ''),
        'production_base' => env('PLAID_PRODUCTION_BASE', 'https://production.plaid.com'),
        'sandbox_base' => env('PLAID_SANDBOX_BASE', 'https://sandbox.plaid.com'),
    ],

    // The staff help assistant. Without a key, the Help button answers from resources/help by keywords.
    'anthropic' => [
        'api_key' => env('ANTHROPIC_API_KEY', ''),
        'model' => env('ANTHROPIC_MODEL', 'claude-opus-5-6'),
        'api_base' => env('ANTHROPIC_API_BASE', 'https://api.anthropic.com'),
        // Questions Claude answers in a day, per person and for everyone. After that the guides answer.
        'daily_per_person' => (int) env('ANTHROPIC_DAILY_PER_PERSON', 60),
        'daily_total' => (int) env('ANTHROPIC_DAILY_TOTAL', 400),
        // Voice commands Claude works out in a day. After that the browser's own rules manage alone.
        'voice_daily_per_person' => (int) env('ANTHROPIC_VOICE_DAILY_PER_PERSON', 200),
        'voice_daily_total' => (int) env('ANTHROPIC_VOICE_DAILY_TOTAL', 1000),
    ],

    // Facebook lead ads (Graph API leadgen webhook). Off until the app secret, verify token and page token are set.
    'facebook_leads' => [
        'app_secret' => env('FACEBOOK_APP_SECRET', ''),
        'verify_token' => env('FACEBOOK_VERIFY_TOKEN', ''),
        'page_access_token' => env('FACEBOOK_PAGE_ACCESS_TOKEN', ''),
        'graph_version' => env('FACEBOOK_GRAPH_VERSION', 'v25.0'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
