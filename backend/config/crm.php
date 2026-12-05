<?php

return [
    // Public URL of the Next.js frontend. Password links in emails point here.
    'frontend_url' => env('CRM_FRONTEND_URL', 'http://localhost:3100'),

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

    // Shared with the Next.js server (same value as its CRM_PROXY_SECRET). Lets it forward the
    // visitor's IP so sign-in rate limits apply per visitor. Empty disables forwarding.
    'proxy_secret' => env('CRM_PROXY_SECRET', ''),
];
