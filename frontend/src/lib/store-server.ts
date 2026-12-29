import "server-only";
import { ApiError, crmApi } from "./api";

let known: { at: number; open: Promise<boolean> } | null = null;

/** Whether the online store is open, for the portal's menu. Asked again after ten minutes, not with every page and save. */
export function storeOpen(): Promise<boolean> {
  if (known && Date.now() - known.at < 600_000) return known.open;
  // Null: Laravel put it into the first page that the store is closed (PageShell.php).
  const open = crmApi<unknown>("/public/store?summary=1", { authenticated: false }).then((answer) => answer !== null, (error: unknown) => {
    // Without an answer nobody knows. The next page asks again.
    if (!(error instanceof ApiError && error.status === 404)) known = null;
    return false;
  });
  known = { at: Date.now(), open };
  return open;
}
