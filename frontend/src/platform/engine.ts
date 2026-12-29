import type { ReactNode } from "react";

/**
 * Going from page to page. Set up once by entry.browser.tsx; links, forms and the voice use `navigator`.
 */
type Go = { scroll?: boolean };
export type Navigator = {
  push: (to: string, options?: Go) => void;
  replace: (to: string, options?: Go) => void;
  /** Reads the page on the screen again. Half-filled forms stay. */
  refresh: () => void;
  back: () => void;
  forward: () => void;
  /** Loads the code of a page, so that it opens at once. */
  prefetch: (to: string) => void;
  /** Works a page out ahead, with its data, because somebody is about to open it. */
  prepare: (to: string) => void;
  onAddress: (then: () => void) => () => void;
};

/** What an action ends with when it went to another page. Nobody has to deal with it. */
export class Moved extends Error {}

/** A part of a page that comes after it (later.tsx), under its number. */
export type Part = { id: number; content?: ReactNode; failed?: boolean };
export const parts: { of: (id: number) => Promise<Part>; /** The part, when it is there already. */ now: (id: number) => Part | undefined; /** One is on the screen now, and the page may be longer. */ shown: () => void } =
  { of: (id) => Promise.resolve({ id }), now: () => undefined, shown: () => undefined };

const listeners = new Set<() => void>();
export const addressChanged = () => { for (const then of listeners) then(); };

export const navigator: Navigator = {
  push: (to) => location.assign(to),
  replace: (to) => location.replace(to),
  refresh: () => location.reload(),
  back: () => history.back(),
  forward: () => history.forward(),
  prefetch: () => undefined,
  prepare: () => undefined,
  onAddress: (then) => { listeners.add(then); return () => { listeners.delete(then); }; },
};
