import "server-only";

type Entry = { at: number; value: unknown };
const kept = new Set<Map<string, Entry>>();
let changed = false;
let working = false;

/**
 * Asks once and remembers: several parts of a page want the same thing, like who is signed in. Forgotten after a few
 * seconds and after every save, so nobody looks at something old.
 */
export function cache<A extends (string | number | boolean | null | undefined)[], R>(ask: (...args: A) => R, seconds = 5): (...args: A) => R {
  const answers = new Map<string, Entry>();
  kept.add(answers);
  return (...args) => {
    const key = JSON.stringify(args);
    const known = answers.get(key);
    if (known && Date.now() - known.at < seconds * 1000) return known.value as R;
    const value = ask(...args);
    answers.set(key, { at: Date.now(), value });
    // A problem is not remembered: the next try may work.
    if (value instanceof Promise) value.catch(() => { if (answers.get(key)?.value === value) answers.delete(key); });
    return value;
  };
}

export function forget() {
  for (const answers of kept) answers.clear();
}

/** Something was saved: the page on the screen is read again when the action is over. Which page it names makes no difference here. */
export function revalidatePath(_path: string, _type?: "layout" | "page") {
  changed = true;
}

/** Whether anything was saved since the last call. */
export function takeChanged() {
  const was = changed;
  changed = false;
  return was;
}

/** Set while something is being saved. */
export function saving(now: boolean) {
  working = now;
}
export const isSaving = () => working;

/** How often the server said no to somebody who was thought to be signed in, or to have a right. */
export const doubts = { times: 0 };
