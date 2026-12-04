<?php

return [
    // Public URL of the Next.js frontend. Password links in emails point here.
    'frontend_url' => env('CRM_FRONTEND_URL', 'http://localhost:3100'),

    // Session length in minutes for a normal sign-in and for "Remember me".
    'session_minutes' => (int) env('CRM_SESSION_MINUTES', 480),
    'remember_minutes' => (int) env('CRM_REMEMBER_MINUTES', 43200),
];
