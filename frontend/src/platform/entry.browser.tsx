import { startTransition, use, useLayoutEffect, useState, useTransition } from "react";
import { createRoot } from "react-dom/client";
import { createFromReadableStream, setServerCallback } from "@vitejs/plugin-rsc/browser";
import "./styles";
import { addressChanged, Moved, navigator, parts, type Part } from "./engine";
import { loadPages } from "./load-pages";
import { Outlet, ViewContext, waitingPage, type Node, type View } from "./router";
import type { Match, Metadata, Outcome, Pages } from "./types";
import { stayConnected } from "./warm";

/** A view on its way to the screen, and what becomes of the browser's address and scroll position then. */
type Arrival = View & { title: string; metadata: Metadata; entry: "push" | "replace" | "stay"; hash: string; scroll: "top" | "stay" | number; trip?: number;
  /** Stands in until the page is there: its placeholder, or how it looked before. */ waiting?: boolean;
  /** Something stood in for it, so it doesn't make an entrance of its own. */ waited?: boolean;
  /** What it asked the server for. */ reads?: Set<string> };
type Trip = { entry: Arrival["entry"]; scroll: Arrival["scroll"]; /** Reads the layouts again too. */ fresh?: boolean; /** The page starts afresh, with empty forms. */ anew?: boolean; /** Worked out before anybody pressed: nothing may leave this page. */ ahead?: boolean };

const pages: Pages = await loadPages();
let current: Arrival | null = null;
let show: (next: Arrival | Promise<Arrival>) => void = () => undefined;
let turn = 0;

/* ------------------------------------------------------------------ the browser's history */

/** Every place in the history has a number. Going back shows what was there, at once and where it was scrolled to. */
type Place = { place: number };
const seen = new Map<number, Arrival>();
/** How pages looked the last time, by address. They are on the screen at once when somebody comes back, and are read again behind it. */
const kept = new Map<string, { view: Arrival; at: number }>();
const keepFor = 10 * 60_000;
/** A page that is worked out because somebody is about to open it. */
let prepared: { address: string; at: number; view: Promise<Arrival> } | null = null;
const preparedFor = 8_000;
const isPrepared = (to: URL) => prepared?.address === addressOf(to) && Date.now() - prepared.at < preparedFor;
/** Something changed: nothing from before is shown any more. */
function forgetPages() {
  seen.clear();
  kept.clear();
  prepared = null;
}
const scrolled = new Map<number, number>();
const numberOf = (state: unknown) => (state as Place | null)?.place;
let last = Math.max(0, numberOf(history.state) ?? 0);
let place = last;
const pushState = history.pushState.bind(history);
const replaceState = history.replaceState.bind(history);
history.scrollRestoration = "manual";
replaceState({ ...history.state, place }, "");
// Tabs write their name into the address themselves. The place keeps its number.
history.replaceState = (state, unused, url) => { replaceState({ ...state, place }, unused, url); addressChanged(); };
history.pushState = (state, unused, url) => { place = ++last; pushState({ ...state, place }, unused, url); addressChanged(); };

const scrollKey = "crm-scroll";
addEventListener("pagehide", () => { try { sessionStorage.setItem(scrollKey, JSON.stringify([location.href, scrollY])); } catch { /* no storage */ } });
function scrollBeforeReload(): number | "top" {
  try {
    const [href, y] = JSON.parse(sessionStorage.getItem(scrollKey) ?? "[]") as [string?, number?];
    const kind = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    return href === location.href && typeof y === "number" && kind !== "navigate" ? y : "top";
  } catch { return "top"; }
}

/* ------------------------------------------------------------------ from an address to a view */

const treeOf = (flight: Uint8Array[]) => createFromReadableStream(new ReadableStream<Uint8Array>({
  start(controller) { for (const chunk of flight) controller.enqueue(chunk); controller.close(); },
})) as Node["tree"];

/** Leaves this copy of the CRM: for downloads, other sites, and after an update. Nothing else happens until the browser is gone. */
function leave(to: string, replace: boolean): Promise<never> {
  location[replace ? "replace" : "assign"](to);
  return new Promise(() => undefined);
}

const rules = Object.entries(JSON.parse(document.documentElement.dataset.rules ?? "{}") as Record<string, string>);
const rulesOf = (path: string) => rules.find(([start]) => path.startsWith(start))?.[1];

async function arrive(to: URL, trip: Trip, hops = 0): Promise<Arrival> {
  const match = to.origin === location.origin ? pages.match(to.pathname) : null;
  const from = current;
  // Laravel knows other addresses too. And what a browser may do on a page is settled when it loads (PagePolicy.php).
  if (from ? !match || rulesOf(to.pathname) !== rulesOf(from.pathname) : !match && hops) {
    if (trip.ahead) throw new Error("Only when somebody goes there");
    return leave(to.href, trip.entry !== "push");
  }
  const at: Match = match ?? { segments: [], params: {} };
  const search = to.search;
  // Layouts that are on the screen already stay, with the timer and the menu in them.
  const stays = (level: number) => !trip.fresh && level < at.segments.length - 1 && at.segments[level].key === from?.nodes[level]?.key && from.nodes[level].dir === at.segments[level].dir && from.nodes[level].tree !== undefined;
  let outcomes: (Outcome | null)[];
  let metadata: Metadata;
  const before = pages.lastPart();
  const reads = pages.listReads();
  try {
    [metadata, ...outcomes] = await Promise.all([pages.metadata(at, search), ...at.segments.map((_, level) => stays(level) ? null : pages.render(at, level, search))]);
  } catch (error) {
    // Its file is gone: the CRM was updated while this tab was open. Loading the page brings the new version.
    if (from && !trip.ahead) return leave(to.href, trip.entry !== "push");
    throw error;
  }
  const redirect = outcomes.find((outcome) => outcome?.kind === "redirect");
  if (redirect?.kind === "redirect") {
    if (hops > 12) throw new Error("Too many redirects");
    return arrive(new URL(redirect.to, to), trip, hops + 1);
  }
  const nodes: Node[] = [];
  for (const [level, segment] of at.segments.entries()) {
    const outcome = outcomes[level];
    const { key, dir } = segment;
    nodes.push(!outcome ? from!.nodes[level]
      : outcome.kind === "ready" ? { key, dir, tree: treeOf(outcome.flight) }
        : outcome.kind === "missing" ? { key: `${key}!`, dir, missing: true } : { key: `${key}!`, dir, failed: { error: outcome.kind === "failed" ? outcome.error : null } });
    if (outcome && outcome.kind !== "ready") break;
  }
  // The same page again, after a save or with another filter: all of it changes at once. Another page is shown as soon as its upper part is there.
  const samePage = Boolean(from) && nodes.at(-1)?.key === from!.nodes.at(-1)?.key;
  await (samePage ? partsAfter(before) : Promise.race([partsAfter(before), new Promise((then) => setTimeout(then, 40))]));
  if (trip.anew) turn++;
  const { title } = metadata;
  return {
    match: at, pathname: to.pathname, search, hash: to.hash, nodes, metadata, turn: trip.anew || !from ? turn : from.turn,
    title: typeof title === "object" ? title.absolute : [title, document.documentElement.dataset.site].filter(Boolean).join(" | "), entry: trip.entry, scroll: trip.scroll, reads,
  };
}

const here = () => new URL(location.href);
const addressOf = ({ pathname, search }: { pathname: string; search: string }) => pathname + search;

/** The last trip that was started, and where it goes until it is on the screen. Whatever arrives after a later one started is not shown. */
let newest = 0;
let goal: { to: URL; trip: Trip } | null = null;
/** How often somebody chose to go somewhere. */
let choices = 0;

async function setOut(to: URL, trip: Trip): Promise<Arrival> {
  const number = ++newest;
  // After a save the menu is read again too, also when the way leads elsewhere by now.
  if (goal?.trip.fresh) trip = { ...trip, fresh: true };
  goal = { to, trip };
  const ready = prepared;
  prepared = null;
  try {
    const known = ready && !trip.fresh && !trip.anew && ready.address === addressOf(to) && Date.now() - ready.at < preparedFor + 100 ? await ready.view.catch(() => null) : null;
    const view = known ?? await arrive(to, trip);
    // Reading the page again led elsewhere, like to the sign-in: the address goes along.
    const elsewhere = trip.entry === "stay" && addressOf(view) !== addressOf(to);
    return { ...view, entry: elsewhere ? "replace" : trip.entry, scroll: elsewhere ? "top" : trip.scroll, trip: number };
  }
  catch (error) { if (number === newest) goal = null; throw error; }
}
/** Reads the page again: the one on the screen, or the one somebody is on the way to. */
const readAgain = () => setOut(goal?.to ?? here(), { ...(goal?.trip ?? { entry: "stay", scroll: "stay" }), fresh: true });

/** Forms and what somebody makes start from what the server says now. */
const alwaysNew = /\/(new|edit|import|copy|convert|create)(\/|$)|[?&](edit|new|saved|created)=/;

/** What can be on the screen before the page itself is: how it looked the last time, else its placeholder. Null when the page on the screen stays until then. */
function standIn(to: URL, trip: Trip): { view: Arrival; atOnce: boolean } | null {
  const from = current;
  const match = pages.match(to.pathname);
  const page = match?.segments.at(-1);
  // The same page with another filter keeps its rows until the new ones are there.
  if (!from || !match || !page || trip.anew || trip.fresh || rulesOf(to.pathname) !== rulesOf(from.pathname) || page.key === from.nodes.at(-1)?.key) return null;
  const nodes: Node[] = [];
  for (const [level, { key, dir }] of match.segments.entries()) {
    const there = from.nodes[level];
    if (level < match.segments.length - 1 && there?.key === key && there.dir === dir && there.tree !== undefined) nodes.push(there);
    else break;
  }
  const base = { entry: trip.entry, scroll: trip.scroll, hash: to.hash, waiting: true };
  const known = kept.get(addressOf(to));
  // The menu around it is the one that is on the screen now.
  if (known && Date.now() - known.at < keepFor && document.cookie.includes("smart_choice_signed_in=") && known.view.nodes.length === match.segments.length && nodes.length === match.segments.length - 1)
    return { view: { ...known.view, ...base, nodes: [...nodes, known.view.nodes.at(-1)!], turn: from.turn }, atOnce: true };
  const waiting = nodes.length ? waitingPage(nodes.at(-1)!.dir) : undefined;
  if (!waiting) return null;
  nodes.push({ key: `${page.key}~`, dir: page.dir, waiting });
  return { view: { match, pathname: to.pathname, search: to.search, nodes, metadata: {}, title: from.title, turn: from.turn, ...base }, atOnce: false };
}

/** Goes to a page. When it takes longer than nobody would notice, something stands in for it. */
function go(to: URL, trip: Trip) {
  const instead = standIn(to, trip);
  const coming = setOut(to, trip);
  // React shows that something is on its way, and lists dim their rows.
  if (!instead) return show(coming);
  const number = newest;
  const meanwhile = () => { if (number === newest) show({ ...instead.view, trip: number }); };
  const timer = setTimeout(meanwhile, instead.atOnce ? 0 : 50);
  coming.then((view) => {
    clearTimeout(timer);
    if (number !== newest) return;
    const stoodIn = current?.waiting && current.trip === number;
    show(!stoodIn ? view : { ...view, waited: true, entry: addressOf(view) === addressOf(to) ? "stay" : "replace", scroll: typeof trip.scroll === "number" ? trip.scroll : to.hash ? "top" : "stay" });
  }, (error: unknown) => { clearTimeout(timer); if (number === newest) show(Promise.reject(error)); });
}

const travel = (to: string, trip: Trip) => {
  const next = new URL(to, location.href);
  // A file or another site: the browser opens that itself. So it does as long as there is nothing on the screen yet.
  if (!current || next.origin !== location.origin || !pages.match(next.pathname)) { location[trip.entry === "replace" ? "replace" : "assign"](next.href); return; }
  // A second press on the same link.
  if (current.waiting && goal && addressOf(goal.to) === addressOf(next) && next.hash === goal.to.hash) return;
  // A page that is being worked out already goes on with what it asked for a moment ago.
  if (!isPrepared(next)) pages.forget();
  choices++;
  // What stands in for the next page may be shorter: where this one was scrolled to is only known now.
  if (trip.entry === "push") leftAt = scrollY;
  go(next, trip);
};
let leftAt: number | null = null;

Object.assign(navigator, {
  push: (to, { scroll = true } = {}) => travel(to, { entry: "push", scroll: scroll ? "top" : "stay" }),
  replace: (to, { scroll = true } = {}) => travel(to, { entry: "replace", scroll: scroll ? "top" : "stay" }),
  refresh: () => { forgetPages(); pages.forget(); show(readAgain()); },
  prefetch: (to) => {
    const at = new URL(to, location.href);
    const match = at.origin === location.origin && pages.match(at.pathname);
    if (match) pages.preload(match).catch(() => undefined);
  },
  prepare: (to) => {
    const next = new URL(to, location.href);
    const address = addressOf(next);
    if (!current || current.waiting || goal || address === location.pathname + location.search || next.origin !== location.origin || !pages.match(next.pathname)) return;
    if (isPrepared(next)) return;
    // Asked now, like on a click: also who is signed in, which may be somebody else since.
    pages.forget();
    const view = arrive(next, { entry: "push", scroll: "top", ahead: true });
    view.catch(() => undefined);
    prepared = { address, at: Date.now(), view };
  },
} satisfies Partial<typeof navigator>);

addEventListener("popstate", (event) => {
  scrolled.set(place, scrollY);
  leftAt = null;
  place = numberOf(event.state) ?? ++last;
  if (numberOf(event.state) === undefined) replaceState({ place }, "");
  addressChanged();
  const to = here();
  // Only another place on the same page.
  if (current && to.pathname === current.pathname && to.search === current.search && to.hash !== current.hash) { current.hash = to.hash; return; }
  const known = seen.get(place);
  const scroll = scrolled.get(place) ?? "top";
  choices++;
  if (known && known.pathname === to.pathname) { goal = null; show({ ...known, search: to.search, entry: "stay", scroll, trip: ++newest }); }
  else { pages.forget(); go(to, { entry: "stay", scroll }); }
});

/** Searches and filters are plain forms: their fields go into the address. The page starts afresh, as after a full load. */
document.addEventListener("submit", (event) => {
  const form = event.target as HTMLFormElement;
  if (event.defaultPrevented || form.method !== "get" || (form.target && form.target !== "_self")) return;
  const to = new URL(form.action);
  if (to.origin !== location.origin || !pages.match(to.pathname)) return;
  event.preventDefault();
  to.search = String(new URLSearchParams([...new FormData(form, event.submitter)].map(([name, value]) => [name, String(value)])));
  travel(to.href, { entry: "push", scroll: "top", anew: true });
});

/** Something about the signed-in person is different: a right, their language, or they signed out in another tab (lib/api.ts). */
addEventListener("crm:person", () => navigator.refresh());

/** The parts of a page that follow it (later.tsx). */
const arrivedParts = new Map<number, { part: Promise<Part>; now?: Part; /** It is clear what became of it. */ known: Promise<void> }>();
function partAt(id: number) {
  const there = arrivedParts.get(id);
  if (there) return there;
  const outcome = pages.part(id);
  const entry: { part: Promise<Part>; now?: Part; known: Promise<void> } = { part: read(), known: Promise.resolve() };
  entry.known = Promise.race([entry.part, outcome?.then((is) => is.kind === "ready" ? entry.part : null)]).then(() => undefined);
  async function read(): Promise<Part> {
    const is = await outcome;
    if (is?.kind === "ready") return { id, content: await treeOf(is.flight) };
    if (is?.kind === "missing") return { id, content: null };
    if (is?.kind === "redirect") navigator.replace(is.to);
    // Forgotten long ago, or nobody is signed in any more: the page finds that out.
    else if (!is || (is.error as { status?: number } | null)?.status === 401) navigator.refresh();
    else { reportError(is.error); return { id, failed: true }; }
    return new Promise<never>(() => undefined);
  }
  void entry.part.then((part) => { entry.now = part; });
  arrivedParts.set(id, entry);
  if (arrivedParts.size > 400) arrivedParts.delete(arrivedParts.keys().next().value!);
  return entry;
}
parts.of = (id) => partAt(id).part;
parts.now = (id) => arrivedParts.get(id)?.now;
/** When every part is there that was started after this one, with the parts in them. */
async function partsAfter(number: number) {
  while (number < pages.lastPart()) {
    const started: Promise<void>[] = [];
    while (number < pages.lastPart()) started.push(partAt(++number).known);
    await Promise.all(started);
  }
}

/** When there is nothing else to do: the code of the pages in the menu, a few at a time. Then they open without waiting for it. */
const warm = new Set<string>();
let warmSoon: ReturnType<typeof setTimeout> | undefined;
async function warmUp() {
  if ((window.navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const wanted: Match[] = [];
  for (const { origin, pathname } of document.querySelectorAll<HTMLAnchorElement>("nav a[href]")) {
    const match = origin === location.origin ? pages.match(pathname) : null;
    const file = match?.segments.at(-1)?.file;
    if (match && file && !warm.has(file)) { warm.add(file); wanted.push(match); }
  }
  const worker = async () => {
    for (let match = wanted.shift(); match; match = wanted.shift()) {
      // A page somebody is waiting for goes first.
      while (goal) await new Promise((next) => setTimeout(next, 150));
      await new Promise<void>((next) => { if ("requestIdleCallback" in window) requestIdleCallback(() => next(), { timeout: 3000 }); else setTimeout(next, 100); });
      // A file of an older version may be gone. The page itself deals with that.
      await pages.preload(match).catch(() => undefined);
    }
  };
  // The browser has six connections: enough are left for whoever presses something.
  await Promise.all([worker(), worker(), worker()]);
}

/* ------------------------------------------------------------------ saving */

/** Forms and buttons call their action by its name (lib/*-actions.ts). When it changed something, the page is read again before it says "Saved". */
let answered: Promise<unknown> = Promise.resolve();
setServerCallback((id: string, args: unknown[]) => {
  // The answers come in the order people pressed, also when the page is read again in between.
  const before = answered;
  const answer = save(id, args).finally(() => before);
  answered = answer.catch(() => undefined);
  return answer;
});
async function save(id: string, args: unknown[]): Promise<unknown> {
  const chosen = choices;
  const { value, failed, to, changed, followed } = await pages.act(id, args, { place: location.pathname, reads: current?.reads ?? [] });
  if (to !== undefined || changed) {
    forgetPages();
    // Somebody who went elsewhere meanwhile stays there.
    const next = await (to !== undefined && chosen === choices ? setOut(new URL(to, location.href), { entry: "push", scroll: "top", fresh: true, anew: true }) : readAgain());
    if (next.trip === newest) startTransition(() => show(next));
    // Its lower parts may still be asking.
    setTimeout(() => { if (next.reads) followed(next.reads); }, 500);
  }
  if (failed) throw failed.error;
  if (to === undefined) return value;
  // A form that is still there after going elsewhere, like the one in the menu, is as it was before.
  const before = args.at(-1) instanceof FormData ? args.at(-2) : undefined;
  if (before && typeof before === "object") return before;
  // Nothing comes back from an action that goes elsewhere: what a button wanted to do with the answer is left out.
  throw new Moved();
}
addEventListener("unhandledrejection", (event) => { if (event.reason instanceof Moved) event.preventDefault(); });

/* ------------------------------------------------------------------ on the screen */

function say(title: string) {
  document.title = title;
  let referrer = document.querySelector<HTMLMetaElement>("meta[name=referrer]");
  const wanted = current?.metadata.referrer;
  if (!wanted) return referrer?.remove();
  if (!referrer) { referrer = document.createElement("meta"); referrer.name = "referrer"; document.head.append(referrer); }
  referrer.content = wanted;
}

function settle(view: Arrival) {
  if (current === view) return;
  if (current && view.entry === "push") scrolled.set(place, leftAt ?? scrollY);
  leftAt = null;
  const address = view.pathname + view.search + view.hash;
  current = view;
  prepared = null;
  // The address is in the history now, also when the page itself is only on its way.
  if (view.trip === newest) goal = view.waiting && goal ? { ...goal, trip: { ...goal.trip, entry: "stay", scroll: "stay" } } : null;
  if (view.entry === "push" && address !== location.pathname + location.search + location.hash) { place = ++last; pushState({ place }, "", address); }
  else if (view.entry !== "stay") replaceState({ place }, "", address);
  if (!view.waiting) {
    seen.set(place, view);
    if (!alwaysNew.test(addressOf(view)) && view.nodes.every(({ tree }) => tree !== undefined)) {
      kept.delete(addressOf(view));
      kept.set(addressOf(view), { view, at: Date.now() });
      if (kept.size > 30) kept.delete(kept.keys().next().value!);
    }
  }
  // Enough to go back through; more would only fill the memory.
  if (seen.size > 30) seen.delete(seen.keys().next().value!);
  addressChanged();
  if (!view.waiting) {
    say(view.title);
    // Another menu may have come with it, as after signing in.
    clearTimeout(warmSoon);
    warmSoon = setTimeout(warmUp, 600);
  }
  if (view.scroll === "stay") return;
  aim = typeof view.scroll === "number" ? { y: view.scroll } : view.hash ? { id: decodeURIComponent(view.hash.slice(1)) } : null;
  if (view.scroll === "top") scrollTo({ top: 0, behavior: "instant" });
  reach();
}

/** Where to scroll to. A part of the page that arrives later may have it, or make the page long enough. Whoever scrolls themselves is left alone. */
let aim: { y: number } | { id: string } | null = null;
function reach() {
  if (!aim) return;
  if ("y" in aim) {
    scrollTo({ top: aim.y, behavior: "instant" });
    if (scrollY >= aim.y - 1) aim = null;
    return;
  }
  const target = document.getElementById(aim.id);
  if (target) { target.scrollIntoView(); aim = null; }
}
parts.shown = reach;
for (const own of ["wheel", "touchmove", "keydown", "pointerdown"]) addEventListener(own, () => { aim = null; }, { passive: true, capture: true });

function Crm({ first }: { first: Promise<Arrival> }) {
  const [next, setNext] = useState<Arrival | Promise<Arrival>>(first);
  const [busy, start] = useTransition();
  useLayoutEffect(() => { show = (view) => start(() => setNext(view)); }, [start]);
  const view = next instanceof Promise ? use(next) : next;
  useLayoutEffect(() => settle(view), [view]);
  return <ViewContext value={view}>
    <div className="page-progress" data-busy={busy || view.waiting || undefined} data-turning={view.waiting || undefined} data-waited={view.waited || undefined} aria-hidden="true" />
    {view.nodes.length ? <Outlet /> : null}
    <Announcer title={view.title} path={view.pathname} waiting={view.waiting} />
  </ViewContext>;
}

/** Tells people who listen to the page that another one opened. */
function Announcer({ title, path, waiting }: { title: string; path: string; waiting?: boolean }) {
  const [from] = useState(path);
  const [said, say] = useState("");
  // Not while something only stands in for it.
  if (!waiting && (said || path !== from) && said !== title) say(title);
  return <div className="visually-hidden" aria-live="assertive" aria-atomic="true" data-announcer="">{said}</div>;
}

stayConnected();
const start = here();
const first = arrive(start, { entry: "replace", scroll: scrollBeforeReload(), fresh: true });
// As a transition: what index.html shows stays until the page is complete. React would hold it back for a moment after a placeholder of its own.
const root = createRoot(document.getElementById("crm")!, { onRecoverableError: (error) => reportError((error as Error).cause ?? error) });
startTransition(() => root.render(<Crm first={first} />));
// Once it is complete: what this page reads, so that it comes along with it the next time. With a filter it reads something else.
if (!start.search) first.then((view) => setTimeout(() => {
  if (view.reads && current?.pathname === view.pathname && view.nodes.every(({ tree }) => tree !== undefined) && !location.search) pages.teach(view.pathname, view.reads);
}, 1500), () => undefined);
