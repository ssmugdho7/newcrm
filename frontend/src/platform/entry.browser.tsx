import { startTransition, use, useLayoutEffect, useState, useTransition } from "react";
import { createRoot } from "react-dom/client";
import { createFromReadableStream, setServerCallback } from "@vitejs/plugin-rsc/browser";
import "./styles";
import { addressChanged, Moved, navigator } from "./engine";
import { loadPages } from "./load-pages";
import { Outlet, ViewContext, type Node, type View } from "./router";
import type { Match, Metadata, Outcome, Pages } from "./types";

/** A view on its way to the screen, and what becomes of the browser's address and scroll position then. */
type Arrival = View & { title: string; metadata: Metadata; entry: "push" | "replace" | "stay"; hash: string; scroll: "top" | "stay" | number; trip?: number };
type Trip = { entry: Arrival["entry"]; scroll: Arrival["scroll"]; /** Reads the layouts again too. */ fresh?: boolean; /** The page starts afresh, with empty forms. */ anew?: boolean };

const pages: Pages = await loadPages();
let current: Arrival | null = null;
let show: (next: Arrival | Promise<Arrival>) => void = () => undefined;
let turn = 0;

/* ------------------------------------------------------------------ the browser's history */

/** Every place in the history has a number. Going back shows what was there, at once and where it was scrolled to. */
type Place = { place: number };
const seen = new Map<number, Arrival>();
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
  if (from ? !match || rulesOf(to.pathname) !== rulesOf(from.pathname) : !match && hops) return leave(to.href, trip.entry !== "push");
  const at: Match = match ?? { segments: [], params: {} };
  const search = to.search;
  // Layouts that are on the screen already stay, with the timer and the menu in them.
  const stays = (level: number) => !trip.fresh && level < at.segments.length - 1 && at.segments[level].key === from?.nodes[level]?.key && from.nodes[level].dir === at.segments[level].dir && from.nodes[level].tree !== undefined;
  let outcomes: (Outcome | null)[];
  let metadata: Metadata;
  try {
    [metadata, ...outcomes] = await Promise.all([pages.metadata(at, search), ...at.segments.map((_, level) => stays(level) ? null : pages.render(at, level, search))]);
  } catch (error) {
    // Its file is gone: the CRM was updated while this tab was open. Loading the page brings the new version.
    if (from) return leave(to.href, trip.entry !== "push");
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
  if (trip.anew) turn++;
  const { title } = metadata;
  return {
    match: at, pathname: to.pathname, search, hash: to.hash, nodes, metadata, turn: trip.anew || !from ? turn : from.turn,
    title: typeof title === "object" ? title.absolute : [title, document.documentElement.dataset.site].filter(Boolean).join(" | "), entry: trip.entry, scroll: trip.scroll,
  };
}

const here = () => new URL(location.href);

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
  try { return { ...await arrive(to, trip), trip: number }; }
  catch (error) { if (number === newest) goal = null; throw error; }
}
/** Reads the page again: the one on the screen, or the one somebody is on the way to. */
const readAgain = () => setOut(goal?.to ?? here(), { ...(goal?.trip ?? { entry: "stay", scroll: "stay" }), fresh: true });

const travel = (to: string, trip: Trip) => {
  const next = new URL(to, location.href);
  // A file or another site: the browser opens that itself. So it does as long as there is nothing on the screen yet.
  if (!current || next.origin !== location.origin || !pages.match(next.pathname)) { location[trip.entry === "replace" ? "replace" : "assign"](next.href); return; }
  pages.forget();
  choices++;
  show(setOut(next, trip));
};

Object.assign(navigator, {
  push: (to, { scroll = true } = {}) => travel(to, { entry: "push", scroll: scroll ? "top" : "stay" }),
  replace: (to, { scroll = true } = {}) => travel(to, { entry: "replace", scroll: scroll ? "top" : "stay" }),
  refresh: () => { seen.clear(); pages.forget(); show(readAgain()); },
  prefetch: (to) => {
    const at = new URL(to, location.href);
    const match = at.origin === location.origin && pages.match(at.pathname);
    if (match) pages.preload(match).catch(() => undefined);
  },
} satisfies Partial<typeof navigator>);

addEventListener("popstate", (event) => {
  scrolled.set(place, scrollY);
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
  else { pages.forget(); show(setOut(to, { entry: "stay", scroll })); }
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

/** When there is nothing else to do: the code of the pages in the menu, one after the other. Then they open without waiting for it. */
async function warmUp() {
  if ((window.navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const done = new Set<string>();
  for (const { origin, pathname } of document.querySelectorAll<HTMLAnchorElement>("nav a[href]")) {
    const match = origin === location.origin ? pages.match(pathname) : null;
    const file = match?.segments.at(-1)?.file;
    if (!match || !file || done.has(file)) continue;
    done.add(file);
    await new Promise<void>((next) => { if ("requestIdleCallback" in window) requestIdleCallback(() => next(), { timeout: 3000 }); else setTimeout(next, 100); });
    // A file of an older version may be gone. The page itself deals with that.
    await pages.preload(match).catch(() => undefined);
  }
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
  const { value, failed, to, changed } = await pages.act(id, args);
  if (to !== undefined || changed) {
    seen.clear();
    // Somebody who went elsewhere meanwhile stays there.
    const next = await (to !== undefined && chosen === choices ? setOut(new URL(to, location.href), { entry: "push", scroll: "top", fresh: true, anew: true }) : readAgain());
    if (next.trip === newest) startTransition(() => show(next));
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
  if (current && view.entry === "push") scrolled.set(place, scrollY);
  const address = view.pathname + view.search + view.hash;
  current = view;
  if (view.trip === newest) goal = null;
  if (view.entry === "push" && address !== location.pathname + location.search + location.hash) { place = ++last; pushState({ place }, "", address); }
  else if (view.entry !== "stay") replaceState({ place }, "", address);
  seen.set(place, view);
  // Enough to go back through; more would only fill the memory.
  if (seen.size > 30) seen.delete(seen.keys().next().value!);
  addressChanged();
  say(view.title);
  if (typeof view.scroll === "number") scrollTo({ top: view.scroll, behavior: "instant" });
  else if (view.scroll === "top") {
    const target = view.hash && document.getElementById(decodeURIComponent(view.hash.slice(1)));
    if (target) target.scrollIntoView(); else scrollTo({ top: 0, behavior: "instant" });
  }
}

function Crm({ first }: { first: Promise<Arrival> }) {
  const [next, setNext] = useState<Arrival | Promise<Arrival>>(first);
  const [busy, start] = useTransition();
  useLayoutEffect(() => { show = (view) => start(() => setNext(view)); }, [start]);
  const view = next instanceof Promise ? use(next) : next;
  useLayoutEffect(() => settle(view), [view]);
  return <ViewContext value={view}>
    <div className="page-progress" data-busy={busy || undefined} aria-hidden="true" />
    {view.nodes.length ? <Outlet /> : null}
    <Announcer title={view.title} path={view.pathname} />
  </ViewContext>;
}

/** Tells people who listen to the page that another one opened. */
function Announcer({ title, path }: { title: string; path: string }) {
  const [from] = useState(path);
  const [moved, setMoved] = useState(false);
  if (!moved && path !== from) setMoved(true);
  return <div className="visually-hidden" aria-live="assertive" aria-atomic="true" data-announcer="">{moved ? title : ""}</div>;
}

const start = here();
const first = arrive(start, { entry: "replace", scroll: scrollBeforeReload(), fresh: true });
// As a transition: what index.html shows stays until the page is complete. React would hold it back for a moment after a placeholder of its own.
const root = createRoot(document.getElementById("crm")!, { onRecoverableError: (error) => reportError((error as Error).cause ?? error) });
startTransition(() => root.render(<Crm first={first} />));
first.then(() => setTimeout(warmUp, 1500), () => undefined);
