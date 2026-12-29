import "server-only";

/**
 * How a page waits for the server once, and not once per request.
 *
 * Bluehost closes a connection after five quiet seconds, and a new one costs half a second for every request that is sent
 * side by side. Therefore:
 * - reads that start together travel in one request (GET /together, backend/app/Support/Browser/ReadTogether.php);
 * - what a page read the last time comes along when it is opened (backend/app/Support/Browser/PageReads.php);
 * - a save brings along what the page will read again (X-Read-Along, backend/app/Http/Middleware/SendFreshReads.php).
 *
 * Only addresses are remembered, never what was answered, and none with something a person typed.
 */

/** Null: there was no connection. */
type Answer = Response | null;
type Send = (path: string) => Promise<Answer>;
type Part = { s: number; b: unknown; t?: number };

/** The server answers no more at once (ReadTogether::MOST). */
const most = 16;
const longest = 6000;
/** Reads that start within so many milliseconds of each other belong together; the first waits no longer than the second number. */
const wait = 4;
const waitAtMost = 16;
/** A read that kept the others waiting this long goes alone from then on. */
const slow = 250;

const shape = (path: string) => path.split("?")[0].replace(/\d+/g, "0");
const typed = /[?&](search|q|query|name|email|phone|token)=[^&]/i;

/* ------------------------------------------------------------------ several in one request */

type Waiting = { path: string; send: Send; done: (answer: Answer | Promise<Answer>) => void; fail: (error: unknown) => void };
const alone = new Set<string>();
let possible = true;
let waiting: Waiting[] = [];
let since = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** One read of the API, for somebody who is signed in. */
export function get(path: string, send: Send): Promise<Answer> {
  // Timers of a tab in the background run once a second.
  if (!possible || document.hidden || path.length > longest / 2 || alone.has(shape(path))) return send(path);
  return new Promise((done, fail) => {
    if (!waiting.length) since = performance.now();
    waiting.push({ path, send, done, fail });
    clearTimeout(timer);
    if (waiting.length >= most) depart();
    else timer = setTimeout(depart, Math.max(0, Math.min(wait, waitAtMost - (performance.now() - since))));
  });
}

function depart() {
  const all = waiting;
  waiting = [];
  let group: Waiting[] = [];
  let length = 0;
  const go = () => {
    if (group.length === 1) group[0].done(group[0].send(group[0].path));
    else if (group.length) void together(group);
    group = [];
    length = 0;
  };
  for (const one of all) {
    const more = encodeURIComponent(one.path).length + 5;
    if (length + more > longest) go();
    group.push(one);
    length += more;
  }
  go();
}

async function together(group: Waiting[]) {
  let parts: Part[] | undefined;
  try {
    const answer = await group[0].send(`/together?${group.map(({ path }) => `r[]=${encodeURIComponent(path)}`).join("&")}`);
    // No connection, or the server is busy: each of them asks again in a moment (lib/api.ts).
    if (!answer || [502, 503, 504].includes(answer.status)) return group.forEach(({ done }) => done(answer && answer.clone()));
    if (answer.ok) parts = (await answer.json() as { r: Part[] }).r;
    else if (answer.status === 404) possible = false;
  } catch (error) {
    return group.forEach(({ fail }) => fail(error));
  }
  group.forEach(({ path, send, done }, number) => {
    const part = parts?.[number];
    if (part?.s === 0 || (part?.t ?? 0) > slow) alone.add(shape(path));
    done(!part || part.s === 0 ? send(path) : asResponse(part.s, part.b));
  });
}

const asResponse = (status: number, body: unknown, headers?: Headers) =>
  new Response([204, 205, 304].includes(status) ? null : JSON.stringify(body), { status, headers });

/* ------------------------------------------------------------------ what a page reads */

let listing = new Set<string>();
const refused = new Set<string>();

/** From now on, what is read belongs to another page or to the same one drawn anew. The list goes on filling up. */
export const listReads = () => (listing = new Set());
export const noteRead = (path: string) => { listing.add(path); };
/** Asking for this one ahead would be in vain. */
export const noteRefused = (path: string) => { refused.add(path); };

/** Everybody may read these, and pages for people who are signed in do it too: they travel with the others. */
export const isForAll = (path: string) => /^\/public\/(appearance$|store\?summary=1$|knowledge-base(\?|$))/.test(path);

/** What the layouts read. They stay while people go from page to page, and are read again after a save. PageShell.php sends it with every first page. */
const frames: [string, string[]][] = [
  ["/admin/chat", ["/public/appearance", "/auth/me", "/addons/navigation", "/timer", "/notifications", "/settings/upload-types", "/chat/rooms"]],
  ["/admin", ["/public/appearance", "/auth/me", "/addons/navigation", "/timer", "/notifications", "/settings/upload-types", "/public/store?summary=1"]],
  ["/portal", ["/public/appearance", "/auth/me", "/settings/upload-types", "/public/store?summary=1"]],
];
const frameOf = (place: string) => frames.find(([start]) => place === start || place.startsWith(`${start}/`))?.[1] ?? [];

/** "/customers/12/overview" → "/customers/{0}/overview" on the page of customer 12, so that it is known for all of them. Not the 1 of "page=1". */
const general = (place: string, path: string) =>
  (place.match(/\d+/g) ?? []).reduce((text, number, index) => text.replace(new RegExp(`(?<=/|(?<!page)=)${number}(?=[/?&]|$)`, "g"), `{${index}}`), path);
const filled = (place: string, path: string) => (place.match(/\d+/g) ?? []).reduce((text, number, index) => text.replaceAll(`{${index}}`, number), path);

/** Tells Laravel what a page read that was opened by its address. The next time the answers are in the page itself. */
export function teach(place: string, reads: Set<string>) {
  try {
    if (!frameOf(place).length || !/^[/\w-]+$/.test(place) || document.cookie.includes("smart_choice_visiting=")) return;
    const known = new Set(JSON.parse(document.getElementById("crm-start")?.dataset.known || "[]") as string[]);
    const own = [...reads].filter((path) => !frameOf(place).includes(path) && !refused.has(path) && !alone.has(shape(path)) && !typed.test(path) && path.length < 600 && /^[\x21-\x7e]+$/.test(path)).slice(0, most);
    if (own.length === known.size && own.every((path) => known.has(path))) return;
    void fetch("/api/v1/page-reads", {
      method: "PUT", credentials: "same-origin", headers: { Accept: "application/json", "Content-Type": "application/json", "X-CRM-Browser": "session" },
      body: JSON.stringify({ page: place.replace(/\d+/g, "#"), reads: own.map((path) => general(place, path)) }),
    }).catch(() => undefined);
  } catch { /* The next time the page asks for it itself, as this time. */ }
}

/* ------------------------------------------------------------------ brought along by a save */

/** As long as a page takes to ask for what it shows. */
const freshFor = 2000;
let fresh: { at: number; reads: Map<string, unknown> } | null = null;
let changes = 0;
let running = 0;

/** What came along with the last save, if this was part of it. */
export function brought(path: string): unknown {
  if (fresh && performance.now() - fresh.at > freshFor) fresh = null;
  return fresh?.reads.get(path);
}
export const forgetBrought = () => { fresh = null; };

/** What an action was followed by the last time: how many times it saved something, and which reads came after it ("page": those of the page it was used on). */
type Habit = { writes: number; reads: "page" | string[]; misses: number };
const storage = "crm:saves";
const habits: Record<string, Habit> = (() => {
  try { return JSON.parse(localStorage.getItem(storage) ?? "{}") as Record<string, Habit>; } catch { return {}; }
})();
/** An action at work. */
type Work = { id: string; place: string; onScreen: string[]; writes: number; saved: boolean };
let work: Work | null = null;

function expected({ id, place, onScreen }: Work): string[] {
  const reads = habits[id]?.reads ?? "page";
  return reads === "page" ? onScreen : reads.map((path) => filled(place, path));
}

/** An action begins. What it saves brings along what is probably read right after it. */
export function beginWork(id: string, place: string, reads: Iterable<string>) {
  const mine: Work = work = { id, place, onScreen: [...new Set([...reads, ...frameOf(place)])], writes: 0, saved: false };
  return {
    end: () => { if (work === mine) work = null; },
    /** What was read after it, for the next time. */
    followed(after: Set<string>) {
      const all = [...after];
      if (!mine.writes || !mine.saved || !all.length) return;
      const guess = expected(mine);
      const right = all.every((path) => guess.includes(path));
      const samePage = all.every((path) => mine.onScreen.includes(path));
      const reads = samePage ? "page" as const : all.some((path) => typed.test(path)) || all.length > most ? [] : all.map((path) => general(place, path));
      const misses = right ? 0 : Math.min(9, (habits[id]?.misses ?? 0) + 1);
      delete habits[id];
      habits[id] = { writes: mine.writes, reads, misses };
      const names = Object.keys(habits);
      if (names.length > 80) delete habits[names[0]];
      try { localStorage.setItem(storage, JSON.stringify(habits)); } catch { /* Known until the tab is closed. */ }
    },
  };
}

function along(): string | null {
  if (!work) return null;
  const habit = habits[work.id];
  // Reading for nothing would only make the save slower: only with its last change, and not when it was wrong twice.
  if (habit ? habit.misses > 1 || habit.writes !== work.writes : work.writes !== 1) return null;
  const list: string[] = [];
  let length = 2;
  for (const path of expected(work)) {
    if (list.length >= most || refused.has(path) || alone.has(shape(path)) || !/^[\x21-\x7e]+$/.test(path) || length + path.length > 4000) continue;
    list.push(path);
    length += path.length + 5;
  }
  return list.length ? JSON.stringify(list) : null;
}

/** For everything that saves: sends it, and keeps what came along with the answer for the page that is read right after. */
export async function change(send: (headers: Record<string, string>) => Promise<Answer>): Promise<Answer> {
  fresh = null;
  const mine = ++changes;
  const job = work;
  if (job) job.writes++;
  // With two at the same time nobody knows whether the first answer knows of the second change. Then the page simply asks again.
  const wanted = running++ === 0 ? along() : null;
  try {
    const answer = await send(wanted ? { "X-Read-Along": wanted } : {});
    if (job) job.saved = Boolean(answer?.ok);
    if (!answer?.headers.has("X-Read-Along")) return answer;
    const all = await answer.json() as { status: number; answer: unknown; reads: [string, unknown][] };
    if (mine === changes) fresh = { at: performance.now(), reads: new Map(all.reads) };
    return asResponse(all.status, all.answer, answer.headers);
  } finally {
    running--;
  }
}
