import "server-only";
import type { ReactNode } from "react";
import { draw } from "./draw";
import { LaterPart, PartWaiting } from "./later-part";
import type { Outcome } from "./types";

const parts = new Map<number, Promise<Outcome>>();
/** More than the pages somebody can go back to have together. */
const most = 400;
let last = 0;

/** What a part turned out to be. entry.browser.tsx fetches it under its number. */
export const partOf = (id: number) => parts.get(id);
/** The number of the last one that was started. */
export const lastPart = () => last;

/**
 * The lower parts of a page: the page opens without them, with a placeholder where they go, and they follow as soon as
 * they have their data. They ask for it at the same moment as the page. When a page is read again after a save, what was
 * there stays until all of it is new.
 */
export function Later({ children, rows, waiting }: { children: ReactNode; /** About how many lines it will have. */ rows?: number; /** Another placeholder. */ waiting?: ReactNode }) {
  const id = ++last;
  parts.set(id, draw(children));
  if (parts.size > most) parts.delete(parts.keys().next().value!);
  return <LaterPart id={id}>{waiting ?? <PartWaiting rows={rows} />}</LaterPart>;
}
