/**
 * For parts of a page that ask Laravel themselves and want its bare answer, like the open chat or the voice. Pages and
 * actions use lib/api.ts. The header says that the session in the browser's cookie counts (BrowserSession.php).
 */
export function askCrm(path: string, { body, ...options }: Omit<RequestInit, "body" | "headers"> & { body?: unknown } = {}): Promise<Response> {
  return fetch(`/api/v1${path}`, {
    cache: "no-store",
    credentials: "same-origin",
    ...options,
    headers: { Accept: "application/json", "X-CRM-Browser": "session", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
  });
}
