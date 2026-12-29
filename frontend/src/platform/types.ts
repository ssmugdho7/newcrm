/** What a page may say about itself (`export const metadata`, or `generateMetadata`). */
export type Metadata = {
  title?: string | { absolute: string };
  description?: string;
  /** Pages behind a private link do not tell other sites where the visitor came from. */
  referrer?: "no-referrer";
  /** Written for those who read the page's code: Laravel sends the same as a header for every page. */
  robots?: { index: boolean; follow: boolean };
};

export type Params = Record<string, string>;
export type Search = Record<string, string | string[]>;

/** One layout or page of an address. `key` stays the same as long as it is the same layout or page. */
export type Segment = { file: string; dir: string; key: string };
export type Match = { segments: Segment[]; params: Params };

/** How a layout or page turned out. */
export type Outcome =
  | { kind: "ready"; flight: Uint8Array[] }
  | { kind: "redirect"; to: string }
  | { kind: "missing" }
  | { kind: "failed"; error: unknown };

export type ActionResult = { value?: unknown; failed?: { error: unknown }; to?: string; changed: boolean; /** Tells what the page read after it, so that it comes along with the answer the next time (lib/reads.ts). */ followed: (reads: Set<string>) => void };
/** The page an action was used on, and what it reads. */
export type Used = { place: string; reads: Iterable<string> };

/** What the part with the pages (entry.pages.tsx) does for the part that shows them (entry.browser.tsx). */
export type Pages = {
  match: (pathname: string) => Match | null;
  preload: (match: Match) => Promise<unknown>;
  render: (match: Match, level: number, search: string) => Promise<Outcome>;
  /** A part that comes after its page (later.tsx), by its number. */
  part: (id: number) => Promise<Outcome> | undefined;
  /** The number of the last part that was started. */
  lastPart: () => number;
  metadata: (match: Match, search: string) => Promise<Metadata>;
  act: (id: string, args: unknown[], used: Used) => Promise<ActionResult>;
  /** Everything read from the API so far is asked for again. */
  forget: () => void;
  /** Begins a list of what is read from now on. */
  listReads: () => Set<string>;
  /** Tells Laravel what this page reads. */
  teach: (place: string, reads: Set<string>) => void;
};
