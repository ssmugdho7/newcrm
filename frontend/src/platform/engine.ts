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
  onAddress: (then: () => void) => () => void;
};

/** What an action ends with when it went to another page. Nobody has to deal with it. */
export class Moved extends Error {}

const listeners = new Set<() => void>();
export const addressChanged = () => { for (const then of listeners) then(); };

export const navigator: Navigator = {
  push: (to) => location.assign(to),
  replace: (to) => location.replace(to),
  refresh: () => location.reload(),
  back: () => history.back(),
  forward: () => history.forward(),
  prefetch: () => undefined,
  onAddress: (then) => { listeners.add(then); return () => { listeners.delete(then); }; },
};
