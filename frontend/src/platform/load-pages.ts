import type { Pages } from "./types";

/** The pages are built apart from the rest, into a folder of their own (vite/pages.ts). The page itself says where that is. */
export async function loadPages(): Promise<Pages> {
  return ((await import(/* @vite-ignore */ document.querySelector<HTMLLinkElement>("#crm-pages")!.href)) as { default: Pages }).default;
}
