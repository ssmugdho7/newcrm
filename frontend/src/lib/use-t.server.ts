import { use } from "react";
import { getT } from "./api";
import type { T } from "./i18n";

/**
 * Translator for components that aren't async and may render on the server or in the browser.
 * Import it as "#use-t": package.json picks this file for server components and use-t.client.ts
 * for browser code. Async server components call `await getT()` instead.
 */
export function useT(): T {
  return use(getT());
}
