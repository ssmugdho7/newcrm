<?php

return [
    // The address people open. Password links in emails point here.
    'frontend_url' => env('CRM_FRONTEND_URL', 'http://localhost:8000'),

    // The built screens (npm run build in frontend/). They belong to this release, so both change at the same moment.
    'frontend_build' => base_path('public/frontend'),

    // Session length in minutes for a normal sign-in and for "Remember me".
    'session_minutes' => (int) env('CRM_SESSION_MINUTES', 480),
    'remember_minutes' => (int) env('CRM_REMEMBER_MINUTES', 43200),

    // Overdue invoice emails. Off by default so importing old unpaid invoices sends nothing until you decide.
    'overdue_reminders' => (bool) env('CRM_OVERDUE_REMINDERS', false),
    'overdue_reminder_days' => (int) env('CRM_OVERDUE_REMINDER_DAYS', 7),

    // Close tickets that have waited on the customer this many days. 0 turns it off.
    'ticket_auto_close_days' => (int) env('CRM_TICKET_AUTO_CLOSE_DAYS', 0),

    // Name shown beside the account in authenticator apps for two-step sign-in.
    'two_factor_issuer' => env('CRM_TWO_FACTOR_ISSUER', 'Smart Choice CRM'),

    // Only for a server that passes requests on to this one and knows this value too. Lets it forward the
    // visitor's IP so sign-in rate limits apply per visitor. Empty disables forwarding.
    'proxy_secret' => env('CRM_PROXY_SECRET', ''),
];
