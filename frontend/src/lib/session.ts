import "server-only";

/**
 * What signing in answers. Laravel keeps the session in a cookie that scripts can't read
 * (backend/app/Http/Middleware/BrowserSession.php), so no token comes by here.
 */
export type SessionResponse = { user: { role: string } };
export type TwoFactorResponse = { two_factor: true };
