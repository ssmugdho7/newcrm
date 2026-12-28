/** Voice commands, part 11: carry out one command, and say in one short line what happened. */
import { answer, type Ask, type Figures, type Where } from "./answers";
import { add, agree, asking, bestInMenus, deletes, door, edit, firstMenu, mark, remove } from "./change";
import type { Plan, Question } from "./brain";
import type { Card } from "./stage";
import { pageAt } from "./questions";
import { chatLine, type Chat } from "./talk";
import { shorter, swapped } from "./exact";
import { fillAll, filled } from "./fill";
import {
  arrived,
  besides,
  type Box,
  boxes,
  buttons,
  chatBeside,
  choiceBox,
  closeChoices,
  closeTop,
  emptyBox,
  fill,
  findBox,
  findButton,
  findButtons,
  foldAway,
  forgetWork,
  goTo,
  guarded,
  inRow,
  keep,
  lastSpot,
  missing,
  nameOf,
  nameOfBox,
  neighbour,
  openBox,
  openChoices,
  openLine,
  pickChoice,
  lines,
  pointAt,
  pressIt,
  readScreen,
  rows,
  saveButton,
  scroll,
  searchBox,
  tabs,
  setCheck,
  settled,
  shown,
  filtered,
  shows,
  shut,
  sums,
  top,
  total,
  unsaved,
  until,
  wait,
  whoAmI,
  windowOnTop,
  workInLine,
  newLine,
  write,
  wroteIn,
  workOn,
  rewrite,
  writtenIn,
  kept,
  sortBy,
  type Holds,
  type Press,
  type Way,
} from "./hands";
import { labelWords, ways, type Part } from "./fields";
import { alter, elsewhere as altersElsewhere } from "./alter-act";
import type { Setting } from "./labels";
import { guesses, understand } from "./mend";
import { nameWords, teamName } from "./names";
import { beside, byEar, entry, findOpener, mine, onPage, without } from "./seen";
import { text, type TextKey } from "./text";
import type { Catalog, Command, Create, Heard } from "./understand";
import { fileNames, isPronoun } from "./everyday";
import { alike, isSmall, matchName, plain, toWords, words, type Lang } from "./words";

export type Found = {
  title: string;
  /** The page in the menu it belongs to. */ page?: string;
  /** It has no page of its own: the row with this name. */ row?: string;
  detail?: string;
  href?: string;
  /** "Did you mean…?": the command itself. */ heard?: Heard;
  /** They were asked about leaving what they wrote. */ leave?: boolean;
};
/** What each CRM gives the voice: its pages, and how to move around. */
export type App = {
  catalog: Catalog;
  go: (href: string) => void;
  refresh: () => void;
  theme: (dark: boolean) => void;
  /** Everything there is, also what this person cannot open: to say so. */
  all?: Catalog;
  /** "Yes, delete it" does the last step, too. Without this it stays with the person. */
  deletes?: boolean;
  /** Open the help chat with this question. Gives its answer, "" when there is none. */
  ask: (question: string) => Promise<string>;
  /** Only open it. */ helper?: () => void;
  /** `wide`: also colleagues, prices and the lists under Setup. */
  find: (q: string, wide?: boolean) => Promise<Found[]>;
  /** Every setting this person may change, by name. */ settings?: () => Promise<Setting[]>;
  /** Where the own profile is changed. */ mine?: string[];
  /** The numbers behind a question about the business. "denied": this person may not see them. */
  figures?: (ask: Ask) => Promise<Figures | "denied" | null>;
  /** Where the records of an answer are. */ where?: Where;
  /** Only with an AI key: what was meant, when the rules are not sure. Null when it cannot answer now. */
  think?: (question: Question) => Promise<Plan | null>;
};
export type Outcome = {
  line: string;
  tone: "ok" | "miss" | "care";
  choices?: Found[];
  /** "Yes" now means save. */ save?: boolean;
  /** It asked whether to save: "no" puts it back. */ asks?: boolean;
  /** What "yes" does, where changing the box would save it at once. */ doIt?: () => Promise<Outcome>;
  /** Puts it back. False when there was nothing to put back. */ undo?: () => Promise<boolean>;
  /** The box filled in last. */ box?: string[];
  /** What "yes, delete it" does now. */ agree?: () => Promise<Outcome>;
  /** The answer of the help chat, to be said when it is there. */ later?: Promise<string>;
  /** The numbers behind the answer. */ card?: Card;
  /** The question it answers, for "and last month?". */ asked?: Ask;
  /** Something is finished: saved, deleted, marked. */ done?: boolean;
};
export type T = (key: TextKey, vars?: Record<string, string | number>) => string;

type State = {
  choices?: Found[];
  save?: boolean;
  asks?: boolean;
  doIt?: () => Promise<Outcome>;
  undo?: () => Promise<boolean>;
  agree?: () => Promise<Outcome>;
  /** Where all of what is on the card is. */ all?: { title: string; href: string };
  /** A card is open. */ card?: boolean;
  /** Counts the sentences. */ turn: number;
  /** The same sentence did this already, before it was over: "scroll down… a little bit". */ instead?: boolean;
};
/** The record on the screen, for "an invoice for this customer". */
type Of = { kind: "customer" | "lead" | "project"; id: string; name: string };
/** The form the voice opened last, and the sentence that did it. `of`: the record they came from. `given`: the form already knows it. */
let opened: { id: string; turn: number; form: Element | null; of?: Of; given?: boolean } = { id: "", turn: -1, form: null };
const KINDS = { customers: "customer", leads: "lead", projects: "project" } as const;
/** What the record on the screen is called, or its window. */
const nameHere = () => (windowOnTop()?.querySelector<HTMLElement>("h1,h2") ?? document.querySelector<HTMLElement>("main .record-name h1, main h1"))?.innerText.trim() ?? "";
function recordHere(): Of | undefined {
  const [, list, id] = /^\/admin\/(customers|leads|projects)\/(\d+)/.exec(location.pathname) ?? [];
  if (!list || !id) return undefined;
  return { kind: KINDS[list as keyof typeof KINDS], id, name: document.querySelector<HTMLElement>("main .record-name h1")?.innerText.trim() ?? "" };
}

/** Whose number it is on this page: the record itself, or the customer an invoice or a project belongs to. */
const PEOPLE = [
  ["customer", /^\/admin\/customers\/(\d+)/],
  ["lead", /^\/admin\/leads\/(\d+)/],
  ["vendor", /^\/admin\/vendors\/(\d+)/],
] as const;
function personHere(): { kind: string; id: number; name: string } | undefined {
  const known = (address: string, name: string) => {
    for (const [kind, at] of PEOPLE) {
      const id = at.exec(address)?.[1];
      if (id) return { kind, id: Number(id), name };
    }
    return undefined;
  };
  const here = location.pathname + location.search;
  const own = known(here, nameHere());
  if (own || !/\/\d+|[?&]open=\d/.test(here)) return own;
  for (const link of (windowOnTop() ?? document.querySelector("main"))?.querySelectorAll<HTMLAnchorElement>("a[href^='/']") ?? []) {
    const theirs = shown(link) && known(link.getAttribute("href")!, link.innerText.trim());
    if (theirs) return theirs;
  }
  return undefined;
}

/** "Log me out", "cierra mi sesión" */
const OUT = /^(?:(?:log|sign)(?: me)? ?out|(?:cierra|cerrar)(?: la| mi)? sesion|sacame)$/;
/** What comes first in a sorted list. */
const FIRST: Partial<Record<Holds, Record<Way, TextKey>>> = {
  past: { down: "newestFirst", up: "oldestFirst" },
  next: { down: "latestFirst", up: "soonestFirst" },
  sum: { down: "highestFirst", up: "lowestFirst" },
  name: { down: "zToA", up: "aToZ" },
};

/** A page can be slow to come: the server makes it first. */
const SLOW = 12_000;
/** A phone number or an e-mail address: another program opens, and the page stays. */
export const outside = (href: string) => /^(?:tel|mailto):/.test(href);
const opens = (c?: Found) => c?.href !== undefined && !c.leave && !outside(c.href);
const LEAVES = ["go", "list", "count", "find", "create", "back", "forward", "reload", "close", "cancel", "page", "all"];
/** Changing or deleting another record than the one that is open: its page opens. */
const elsewhere = (c: Command) =>
  (c.do === "alter" && altersElsewhere(c)) || ((c.do === "edit" || c.do === "mark" || c.do === "delete") && Boolean(c.target.n || c.target.q || c.target.href));

/** `anyway`: they were asked about leaving, and said yes. */
export async function act(command: Command, app: App, lang: Lang, state: State, anyway = false): Promise<Outcome> {
  const from = location.href;
  const window = ["go", "list", "count", "create", "all"].includes(command.do) ? windowOnTop() : null;
  // "Close" is about the help chat while that is open. "The first one" of a card is another page, too.
  const chat = command.do === "close" && !windowOnTop() ? chatBeside() : null;
  const leaving = (LEAVES.includes(command.do) && !chat) || elsewhere(command) || (command.do === "pick" && opens(state.choices?.at(command.n > 0 ? command.n - 1 : -1)));
  // A misheard word must not cost anyone what they wrote. The rest of the sentence that opened the form is fine.
  if (
    leaving &&
    !anyway &&
    !((state.choices?.length || state.card) && ["close", "cancel"].includes(command.do)) &&
    opened.turn !== state.turn &&
    unsaved() &&
    !(command.do === "create" && (stillOpen(command.what.id) || arrived(command.what.href)))
  ) {
    // The card is gone by then: remember the page itself.
    const row = command.do === "pick" ? state.choices!.at(command.n > 0 ? command.n - 1 : -1)! : command.do === "all" ? state.all : undefined;
    const then: Partial<Found> = row?.href ? { href: row.href } : { heard: { command, lang, quick: false, free: false, sure: true } };
    return { line: text(lang, "leaveAsk"), tone: "care", choices: [{ title: text(lang, "leave"), leave: true, ...then }] };
  }
  // Looking for a name is often a misheard box: a new record is not left for that without asking.
  const look = command.do === "find" || command.do === "list" ? command.q : undefined;
  // The window of a record has at most a place for a note: that is no form.
  if (look && !anyway && opened.turn !== state.turn && readScreen().busy && formNow() && boxes().length > 1)
    return { line: text(lang, "leaveLook", { name: look }), tone: "care", choices: [{ title: text(lang, "leave"), heard: { command, lang, quick: false, free: false, sure: true } }] };
  if (!["option", "choices", "focus", "press", "scroll", "close", "cancel", "no", "back", "answer", "chat", "missing"].includes(command.do)) await closeChoices();
  if (anyway && elsewhere(command)) forgetWork();
  const out = await perform(command, app, lang, state);
  if (anyway && LEAVES.includes(command.do)) forgetWork();
  if (window) void leave(window, from, command.do === "create");
  // Another page now, or on its way: "undo" goes back to this one.
  if (!out.undo && out.tone !== "miss" && ["go", "list", "count", "find", "create", "press", "pick", "clear", "page", "sort", "all"].includes(command.do)) return { ...out, undo: () => back(from) };
  return out;
}
/** A new record that was closed or saved: "go back" does not open its empty form once more. */
let shutForm = "";
const shutting = (at: string) => {
  if (/\/(?:new|create)\b|[?&](?:new|create)=/.test(at)) shutForm = at;
};
/** Small talk, and "what page is this?". */
export function talkBack(chat: Chat, app: App, lang: Lang): string {
  if (chat === "me") return whoAmI() ? text(lang, "youAre", { name: whoAmI() }) : text(lang, "youUnknown");
  if (chat !== "where") return chatLine(chat, lang);
  const page = pageAt(location.pathname, app.catalog);
  const list = page ? (page.names[lang][0] ?? page.names.en[0]!) : "";
  const name = (windowOnTop() || location.pathname !== page?.href.split("?")[0] ? nameHere() : "") || list || document.title;
  return list && plain(name) !== plain(list) ? text(lang, "hereRecord", { name, list }) : text(lang, "hereIs", { name });
}
/** One record on a page of its own, or a new one: closing it goes back to its list. */
function toList(app: App): boolean {
  const pages = app.catalog.pages.map((p) => p.href.split("?")[0]!);
  const here = location.pathname;
  if (pages.includes(here)) return false;
  const list = pages.filter((p) => !["/", "/admin"].includes(p) && here.startsWith(`${p}/`)).sort((a, b) => b.length - a.length)[0];
  // The page says itself where it belongs: a new invoice to the invoices, and the changes of a record to that record.
  const own = document.querySelector<HTMLAnchorElement>("main a.back-link[href]")?.getAttribute("href");
  const to = own && (!list || /\/edit$/.test(here)) ? own : list;
  if (!to) return false;
  shutting(location.href);
  app.go(to);
  return true;
}
/** A page that is a form has its own way out. */
function pressCancel(): boolean {
  const hit = openChoices() || windowOnTop() ? null : findButton(["cancel"], 0.9);
  if (!hit || guarded(hit)) return false;
  shutting(location.href);
  pressIt(hit.el);
  return true;
}
const formNow = () => windowOnTop() ?? workOn();
const stillOpen = (id: string) => opened.id === id && opened.form !== null && opened.form.isConnected && formNow() === opened.form;

async function back(from: string): Promise<boolean> {
  if (location.href === from) return false;
  const window = windowOnTop();
  const here = location.href;
  history.back();
  await until(() => location.href === from, 5000);
  if (window) await leave(window, here, false);
  return true;
}

/** Some windows belong to the whole CRM and stay open on the next page, on top of it: close those. */
async function leave(window: HTMLElement, from: string, making: boolean) {
  await until(() => location.href !== from, 1500);
  await wait(150);
  if (window.isConnected && shown(window) && (!making || windowOnTop() !== window)) shut(window);
}

async function perform(command: Command, app: App, lang: Lang, state: State): Promise<Outcome> {
  const tell = (key: TextKey, vars?: Record<string, string | number>) => text(lang, key, vars);
  const from = location.href;
  const ok = (line: string, more?: Partial<Outcome>): Outcome => ({ line, tone: "ok", ...more });
  const miss = (line: string, more?: Partial<Outcome>): Outcome => ({ line, tone: "miss", ...more });
  const name = (names: Record<Lang, string[]>) => names[lang][0] ?? names.en[0] ?? "";

  switch (command.do) {
    case "go":
      app.go(command.page.href);
      return ok(tell("opening", { name: name(command.page.names) }));

    case "list": {
      const { list, page, filter, q } = command;
      if (q && list.search) {
        // "Parker's unpaid invoices": his, and only those.
        const only = filter && list.filters?.[filter];
        const href = both(list.search(q), only);
        app.go(href);
        return openMatch(q, href, tell, name(page.names), Boolean(only));
      }
      const href = filter && list.filters?.[filter];
      if (href) {
        app.go(href);
        return ok(tell("showing", { name: name(page.names) }));
      }
      // No address for this filter: open the list and press the tab with that name.
      app.go(page.href);
      if (!filter || filter === "all") return ok(tell("opening", { name: name(page.names) }));
      await until(() => arrived(page.href), SLOW);
      const tab = await until(() => findButton(filter.split("_")), 2500);
      if (tab && !guarded(tab)) pressIt(tab.el);
      return ok(tell("showing", { name: name(page.names) }));
    }

    case "count": {
      const { page, list, filter, q, money } = command;
      const now = location.pathname + location.search;
      const href = command.here ? now : (q && list?.search && both(list.search(q), filter && list.filters?.[filter])) || (filter && list?.filters?.[filter]) || page.href;
      if (now !== href) app.go(href);
      await until(() => arrived(href), SLOW);
      let last: number | null = null;
      const n = await until(() => {
        const now = total();
        const calm = now !== null && now === last;
        last = now;
        return calm ? { is: now } : null;
      }, 2500);
      const many = n?.is ?? null;
      const plural = name(page.names).toLowerCase();
      const one = app.catalog.creates.flatMap((c) => c.names[lang]).find((x) => matchName(words(x), words(plural)) >= 0.95) ?? plural;
      if (many === null) return ok(tell("countSee", { name: name(page.names) }));
      const called = (noun: string) => (command.said ? (lang === "es" ? `${noun} ${command.said}` : `${command.said} ${noun}`) : noun);
      const line = command.loose
        ? tell("countAll", { count: many, name: plural })
        : q
          ? tell("countOf", { count: many, name: called(many === 1 ? one : plural), q })
          : many
            ? tell(many === 1 ? "countOne" : "countSome", { count: many, name: called(many === 1 ? one : plural) })
            : tell("countNone", { name: called(plural) });
      const sum = money && many ? sums() : "";
      return ok(sum ? `${line} ${sum}.` : line);
    }

    case "answer": {
      const got = (await app.figures?.(command.ask).catch(() => null)) ?? null;
      if (got === "denied") return miss(tell("notForYou"));
      const other = command.or;
      if (!got) return other ? act(other, app, lang, state) : miss(tell("noNumbers"));
      const told = answer(command.ask, got, lang, app.where ?? { record: () => undefined, list: () => undefined });
      if (command.ask.call && command.ask.name && !told.which && !(readScreen().busy && formNow())) {
        const met = await callHere(command.ask, told.nobody ?? false, got, app, lang, state, tell);
        if (met) return met;
      }
      // It was no name: "how many invoices does the system have".
      if (told.nobody && other && !("q" in other && other.q)) return act(other, app, lang, state);
      if (told.which)
        return {
          line: told.line,
          tone: "care",
          choices: told.which.map(({ title, ask }) => ({ title, heard: { command: { do: "answer", ask }, lang, quick: false, free: false, sure: true } })),
          asked: command.ask,
        };
      return { line: told.line, tone: told.nobody ? "miss" : "ok", card: told.card, asked: command.ask };
    }
    case "all":
      if (!state.all) return miss(tell("nothingOpen"));
      app.go(state.all.href);
      return ok(tell("showing", { name: state.all.title }));
    case "chat":
      return ok(talkBack(command.chat, app, lang));
    case "missing": {
      const need = missing();
      return ok(need.length ? tell("stillNeeded", { name: need.slice(0, 5).join(", ") }) : tell("nothingMissing"), { save: !need.length });
    }

    case "choices": {
      const box = choiceBox(command.label, command.in);
      // "The status dropdown", and every row of the list has one: the list's own comes first.
      if (box && !(command.label && inRow(box.el) && words(box.label).length > command.label.length)) return show(box, tell, state, lang);
      if (!command.label) return miss(tell("noDropdowns"));
      const [first, ...others] = await findOpener(command.label);
      if (!first) return miss(tell("noDropdown", { name: command.label.join(" ") }));
      if (others.length) return whichOf([first, ...others], tell, lang, (name) => ({ do: "choices", label: words(name) }));
      if (first.box) return show(first.box, tell, state, lang);
      // What is open already stays open.
      if (first.open) pointAt(first.el);
      else pressIt(first.el);
      return ok(tell("opened", { name: nameOf(first) }));
    }
    case "option": {
      const open = openChoices();
      if (!open && filter?.el.isConnected) return (await filterBy(filter, command.said, app, tell)) ?? miss(tell("noChoice", { name: command.said }));
      if (!open) return miss(tell("noChoice", { name: command.said }));
      const got = await pickChoice(open, command);
      if (!got) return miss(command.n ? tell("noRow") : tell("noChoice", { name: command.said }));
      if ("many" in got) return { line: tell("manyFit", { count: got.many, name: command.said }), tone: "care", save: state.save };
      const need = missing();
      return ok(
        `${got.box ? tell("picked", { name: nameOfBox(got.box), value: got.name }) : `${got.name} ✓`} ${need.length ? tell("stillNeeded", { name: need.slice(0, 3).join(", ") }) : ""}`.trim(),
        { save: !need.length && state.save },
      );
    }

    case "find":
      return find(command.q, app, tell, lang);

    case "create": {
      const { what, lead } = command;
      shutForm = "";
      // "A new status": of which list?
      if (command.or?.length) {
        const each = (c: Create) => ({
          title: name(c.names),
          detail: c.of ? name(c.of.names) : undefined,
          heard: { command: { ...command, what: c, or: undefined }, lang, quick: false, free: false, sure: true },
        });
        return { line: tell("several"), tone: "care", choices: [what, ...command.or].slice(0, 6).map(each) };
      }
      // Made with the button on its own page.
      if (what.press && !stillOpen(what.id)) {
        if (location.pathname !== what.href.split("?")[0]) {
          app.go(what.href);
          if (!(await until(() => location.pathname === what.href.split("?")[0], SLOW))) return miss(tell("noForm", { name: name(what.names) }));
        }
        const old = formNow();
        const out = await add({ do: "add", words: what.press, said: name(what.names), lead, parts: command.parts, there: true }, tell);
        if (formNow() !== old) opened = { id: what.id, turn: state.turn, form: formNow() };
        return out;
      }
      // The empty line at the end of a list.
      if (what.row !== undefined) {
        workInLine(null);
        if (!arrived(what.href)) app.go(what.href);
        const row = await until(() => (arrived(what.href) ? newLine(what.row!) : null), SLOW);
        if (!row) return miss(tell("noForm", { name: name(what.names) }));
        workInLine(row);
        goTo(boxes()[0]!);
        opened = { id: what.id, turn: state.turn, form: formNow() };
        const all: Part[] = lead.length ? [{ label: ["name"], kind: "name", value: lead }, ...command.parts] : command.parts;
        return all.length ? filled(await fillAll(all, true), tell) : ok(tell("newRecord", { name: name(what.names) }));
      }
      workInLine(null);
      // Opened a moment ago, while the sentence was still being said: keep it.
      const isOpen = () => arrived(what.href) && workOn() !== null && boxes().length > 0;
      const mine = isOpen() && stillOpen(what.id);
      const of = mine ? opened.of : recordHere();
      // "An invoice for this customer": the one on the screen. The new form takes it from its address, or by name.
      let href = what.href;
      let given = mine && opened.given;
      let who = "";
      const parts = command.parts.flatMap((p) => {
        if (p.kind !== "customer" || !isPronoun(p.value.map((w) => w.n))) return [p];
        // "For this customer", with no customer on the screen.
        if (!of && !given) who = ` ${tell("whoIs")}`;
        if (!of || given) return [];
        if (!mine && what.from?.includes(of.kind)) {
          href += `${href.includes("?") ? "&" : "?"}${of.kind}=${of.id}`;
          given = true;
          return [];
        }
        return of.kind !== "project" && of.name ? [{ ...p, value: toWords(of.name), exact: of.name }] : [];
      });
      // Already on this page: the form that is here will do.
      const here = mine || (isOpen() && !given);
      if (!here) app.go(href);
      opened = { id: what.id, turn: mine ? opened.turn : state.turn, form: here ? formNow() : null, of, given };
      const ready = here || (await until(() => arrived(href) && isOpen(), SLOW));
      if (!ready) return miss(tell("noForm", { name: name(what.names) }));
      opened.form = formNow();
      if (!lead.length && !parts.length) return ok(tell("newRecord", { name: name(what.names) }) + who, given ? { save: !missing().length } : undefined);
      await wait(60);
      const all: Part[] = lead.length ? [{ label: ["name"], kind: "name", value: lead }, ...parts] : parts;
      const out = filled(await fillAll(all, true), tell, here ? undefined : () => back(from));
      return who ? { ...out, line: out.line + who } : out;
    }

    case "fill": {
      const out = filled(await fillAll(command.parts), tell);
      // The period above a list or a report: show it, and show the old one again on "undo".
      const show = () => {
        const page = filtered();
        if (page) app.go(page);
        return page !== null;
      };
      if (out.tone === "miss" || !show()) return out;
      return { ...out, undo: async () => ((await out.undo?.()) ?? false) && show() };
    }

    case "focus":
    case "step": {
      const box = command.do === "step" ? neighbour(command.by) : findBox({ label: command.label, value: [], in: command.in }, boxes());
      if (!box) return miss(command.do === "step" ? tell("noMoreBoxes") : tell("noBox", { name: command.label.join(" ") }));
      if (command.do === "focus" && (box.el instanceof HTMLSelectElement || (box.el.getAttribute("role") === "combobox" && !(box.el instanceof HTMLInputElement)))) return show(box, tell, state, lang);
      await closeChoices();
      goTo(box);
      return ok(tell("sayValue", { name: nameOfBox(box) }), { save: state.save });
    }

    case "empty": {
      const box = findBox({ label: command.label, value: [], in: command.in }, boxes());
      if (!box) return miss(tell("noBox", { name: command.label.join(" ") }));
      const put = keep(box);
      if (!(await emptyBox(box))) return miss(tell("notEmpty", { name: nameOfBox(box) }));
      goTo(box);
      return ok(tell("emptied", { name: nameOfBox(box) }), {
        undo: async () => {
          put?.();
          return put !== null;
        },
        box: lastSpot(),
      });
    }

    case "rewrite": {
      const box = command.label ? findBox({ label: command.label, value: [], in: command.in }, boxes()) : null;
      const old = box && writtenIn(box);
      if (!box || old === null) return miss(tell("noBox", { name: command.label?.join(" ") ?? "…" }));
      if (!old.trim()) return ok(tell("emptied", { name: nameOfBox(box) }), { save: state.save });
      const now = command.line
        ? `${old.trimEnd()}\n`
        : command.from
          ? swapped(old, command.from.map((w) => w.o).join(" "), command.to!.map((w) => w.o).join(" "))
          : shorter(old, command.cut!, command.n ?? 1);
      if (now === null) return miss(tell("notWritten", { name: command.from!.map((w) => w.o).join(" "), box: nameOfBox(box) }));
      rewrite(box, now);
      wroteIn(box);
      const all = now.replace(/\s+/g, " ").trim();
      return ok(command.line ? tell("newLine") : all ? `${nameOfBox(box)}: ${all.length > 60 ? `…${all.slice(-58)}` : all}` : tell("emptied", { name: nameOfBox(box) }), {
        save: state.save,
        undo: async () => {
          if (box.el.isConnected) rewrite(box, old);
          return box.el.isConnected;
        },
      });
    }
    case "wipe": {
      const puts: Array<() => void> = [];
      // Emptying one can change what else is asked, so look again each time.
      const seen = new Set<HTMLElement>();
      for (;;) {
        const box = boxes().find((b) => !seen.has(b.el));
        if (!box) break;
        seen.add(box.el);
        if (/checkbox|switch|radio/.test(box.el.getAttribute("role") ?? (box.el as HTMLInputElement).type) || !shows(box)) continue;
        const put = keep(box);
        if (put && (await emptyBox(box))) puts.push(put);
      }
      return puts.length
        ? ok(tell("wiped"), {
            undo: async () => {
              for (const put of puts) put();
              return true;
            },
          })
        : ok(tell("wiped"));
    }

    case "edit":
      return edit(command.target, command.parts, app, tell, lang);
    case "alter":
      return (await alter(command, app, tell, lang)) ?? (command.or ? act(command.or, app, lang, state) : miss(tell("noBox", { name: command.tries.at(-1)!.field.join(" ") })));
    case "delete":
      return remove(command, app, tell, lang);
    case "mark":
      return (await mark(command, app, tell, lang)) ?? act({ do: "close" }, app, lang, state);
    case "add": {
      // No reminders on this page: a task with that day does the same.
      const task =
        command.words.includes("reminder") &&
        command.parts.length &&
        !buttons().some((b) => b.el.closest("main") && /^(reminders|recordatorios)\b/.test(plain(b.text))) &&
        !/\/reminders/.test(location.pathname);
      const what = task ? app.catalog.creates.find((c) => c.id === "Task") : undefined;
      if (what)
        return act(
          { do: "create", what, lead: [], parts: command.parts.map((p) => (p.kind === "notes" ? { ...p, label: ["name"], kind: "name" } : { ...p, kind: "due", label: ["due", "date"] })) },
          app,
          lang,
          state,
        );
      return add(command, tell);
    }
    case "agree":
      return agree(tell, state.agree);

    case "press": {
      const { file } = command;
      const near = findButtons(command.words, command.verb ? 0.62 : 0.8);
      const own = command.verb && !file && !near.some((b) => matchName(command.words, words(nameOf(b))) >= 0.9) ? mine(command.words) : null;
      const fits = own ? [own] : near;
      const all = fits.length || !command.verb || file ? fits : beside(command.words);
      // "Show list" on a page with that view: the view itself.
      const view = all.length > 1 ? tabs().filter((t) => words(nameOf(t)).join(" ") === command.words.join(" ")) : [];
      const hits = view.length === 1 ? view : all;
      // "Maria", and two people here are called that.
      if (hits.length > 1 && command.verb && !file) return whichOf(hits, tell, lang);
      const seen = hits[0] ?? null;
      // "Print" is often in the record's own menu, next to its name.
      const hidden =
        seen || !command.verb || openChoices()
          ? null
          : file
            ? await bestInMenus(fileNames(file, command.said))
            : await firstMenu((t) => ways(command.words).some((w) => matchName(w, words(t)) >= 0.8));
      const hit = seen ?? hidden;
      if (hit) {
        // "Delete Cash on hand" is the full name of a button: it asks, like every other one.
        if (deletes(hit) && !file) return remove({ do: "delete", target: {}, words: command.words, said: command.said }, app, tell, lang, hit);
        if (guarded(hit)) {
          pointAt(hit.el);
          return { line: tell("yourself", { name: nameOf(hit) }), tone: "care" };
        }
        if (!openChoices()?.root.contains(hit.el)) await closeChoices();
        // "Open Cloud staging": only its menu carries that name, the row is what they mean.
        const row =
          hit.el.matches("[aria-haspopup=menu]") && !command.words.some((w) => /^(actions?|menu|options?|acciones|opciones)$/.test(w))
            ? rows().find((r) => r.menu === hit.el)
            : undefined;
        if (row) await openLine(row);
        else pressIt(hit.el);
        return ok(tell("pressed", { name: nameOf(hit) }));
      }
      // On a form it was meant for the form. A search would leave it.
      if (!command.verb && readScreen().busy && formNow()) return miss(tell("noButton", { name: command.said }));
      if (!command.verb) return find(command.said, app, tell, lang);
      const box = boxes().find((b) => matchName(command.words, words(b.label)) >= 0.75);
      if (box) {
        if (/checkbox|switch|radio/.test(box.el.getAttribute("role") ?? (box.el as HTMLInputElement).type)) setCheck(box.el, true);
        else box.el.focus();
        return ok(tell("pressed", { name: box.label }));
      }
      if (file) return miss(tell("noFile", { name: tell(file) }));
      // Names are often written the way they sound.
      const { hit: heard, maybe } = byEar(command.words);
      if (heard) {
        pressIt(heard.el);
        return ok(tell("pressed", { name: nameOf(heard) }));
      }
      if (maybe.length) return { ...whichOf(maybe, tell, lang), line: tell(maybe.length > 1 ? "didYouMean" : "didYouMeanOne") };
      const other = await further(command, app, tell, lang);
      if (other) return other;
      return miss(tell("noButton", { name: command.said }));
    }

    case "check": {
      const box = boxes()
        .filter(
          (b) => /checkbox|switch|radio/.test(b.el.getAttribute("role") ?? (b.el as HTMLInputElement).type) && (!command.in || words(b.section).join(" ") === command.in.join(" ")),
        )
        .map((b) => ({ b, s: Math.max(matchName(command.words, words(b.label)), matchName(command.words, labelWords(b.label))) }))
        .sort((a, b) => b.s - a.s)[0];
      if (box && box.s >= 0.6) {
        const put = keep(box.b);
        setCheck(box.b.el, command.on);
        return ok(tell(command.on ? "on" : "off", { name: nameOfBox(box.b) }), {
          undo: async () => {
            put?.();
            return put !== null;
          },
          save: state.save,
        });
      }
      return act({ do: "press", words: command.words, said: command.said, verb: true }, app, lang, state);
    }

    case "pick": {
      // "The seventh one": the card has the first few of the list behind it.
      const further = command.n > (state.choices?.length ?? 0) && new URLSearchParams(location.search).has("q");
      if (state.choices?.length && !further) {
        const c = state.choices.at(command.n > 0 ? command.n - 1 : -1);
        if (c?.heard) return act(c.heard.command, app, lang, { turn: state.turn }, true);
        if (!c?.href) return miss(tell("noRow"), { choices: state.choices });
        if (outside(c.href)) {
          location.href = c.href;
          return ok(tell(c.href.startsWith("tel:") ? "dial" : "write"));
        }
        app.go(c.href);
        if (c.leave) forgetWork();
        return ok(c.leave ? tell("fine") : tell("opening", { name: c.title }));
      }
      const row = rows().at(command.n > 0 ? command.n - 1 : -1);
      if (!row) return miss(tell("noRow"));
      if (!(await openLine(row))) return miss(tell("noRow"));
      return ok(tell("opening", { name: row.name || row.text.slice(0, 60) }));
    }

    case "sort": {
      const at = location.pathname + location.search;
      const out = await sortBy(command.by, command.way);
      // An empty list has no order. It is on the screen, and says so itself.
      if (out === "empty") return command.open ? miss(tell("noRow")) : ok("");
      if (!out) return miss(tell("noColumn", { name: command.said }));
      if (command.open) {
        const row = rows()[0];
        if (!row || !(await openLine(row))) return miss(tell("noRow"));
        return ok(tell("opening", { name: row.name || row.text.slice(0, 60) }));
      }
      const first = out.way && FIRST[out.holds]?.[out.way];
      const undo = async () => {
        app.go(at);
        return true;
      };
      return ok(first ? tell("sortedWay", { name: out.name, way: tell(first) }) : tell("sorted", { name: out.name }), { undo });
    }

    case "page": {
      const at = new URLSearchParams(location.search);
      const list = document.querySelector<HTMLElement>("main [data-pages]");
      if (!list || command.n > Number(list.dataset.pages)) return miss(tell("noPage", { count: command.n }));
      at.set("page", String(command.n));
      app.go(`${location.pathname}?${at}`);
      return ok(tell("onPage", { count: command.n }));
    }

    case "undo":
      return (await state.undo?.()) ? ok(tell("undone")) : miss(tell("noUndo"));

    case "scroll":
      if (command.to === "name") {
        const hit = onPage(command.words);
        if (!hit) return miss(tell("noButton", { name: command.said }));
        pointAt(hit.el);
        return ok(tell("foundIt", { name: nameOf(hit) }));
      }
      return scroll(command.to, command.by, state.instead) ? ok("") : ok(tell(command.to === "up" || command.to === "top" ? "atTop" : "atEnd"));
    case "back": {
      // An open list or window is what they want to get out of. Windows with an own address close by going back.
      const window = windowOnTop();
      if (openChoices() || (window && !/[?&](new|edit|create)=/.test(location.search))) return closeTop() ? ok(tell("closed")) : miss(tell("nothingOpen"));
      const here = location.href;
      history.back();
      if (shutForm && (await until(() => location.href !== here, 1500)) && location.href === shutForm) history.back();
      return ok(tell("back"));
    }
    case "forward":
      history.forward();
      return ok("");
    case "reload":
      app.refresh();
      return ok(tell("reloaded"));
    case "clear":
      app.go(location.pathname);
      return ok(tell("cleared"));
    case "dark":
    case "light":
      app.theme(command.do === "dark");
      return ok(tell(command.do));
    case "next":
    case "previous": {
      // In a form it is the next box.
      const box = formNow() && lastSpot().length ? neighbour(command.do === "next" ? 1 : -1) : null;
      if (box) {
        goTo(box);
        return ok(tell("sayValue", { name: nameOfBox(box) }), { save: state.save });
      }
      const hit = findButton(command.do === "next" ? ["next"] : ["previous"], 0.6) ?? findButton([command.do === "next" ? "next" : "previous", "page"], 0.6);
      if (!hit || guarded(hit)) return miss(tell("noMore"));
      pressIt(hit.el);
      return ok("");
    }

    case "close":
      if (state.choices?.length || state.card) return ok(tell("closed"));
      return (command.words?.length && foldAway(command.words)) || closeTop() || pressCancel() || foldAway() || toList(app) ? ok(tell("closed")) : miss(tell("nothingOpen"));
    case "no":
    case "cancel": {
      // "Shall I save it?" "No": as it was, and out of the form.
      if (state.doIt) return ok(tell("notChanged"));
      if (state.asks && state.undo && !asking()) {
        await state.undo();
        forgetWork();
        if (!pressCancel() && !foldAway()) closeTop();
        return ok(tell("notChanged"));
      }
      if (state.choices?.length || state.card || (command.do === "no" && unsaved() && !asking())) return ok(tell("fine"), { save: state.save });
      // The way out of the form goes before the help chat beside it.
      return (command.do === "cancel" && (pressCancel() || foldAway() || (readScreen().busy && !windowOnTop() && !openChoices() && toList(app)))) || closeTop() ? ok(tell("closed")) : ok(tell("fine"));
    }
    case "yes":
      // Deleting needs the word itself.
      if (state.agree || asking()) return { line: tell("sayDelete"), tone: "care", agree: state.agree };
      if (!state.card && (state.choices?.[0]?.heard || state.choices?.[0]?.leave)) return act({ do: "pick", n: 1 }, app, lang, state);
      if (!state.save) return miss(tell("yesWhat"));
    // falls through: "yes" after filling in means save
    case "save": {
      if (state.doIt) return state.doIt();
      const button = saveButton();
      if (!button) return miss(tell("noSave"));
      if (!button.safe) {
        pointAt(button.el);
        return { line: tell("yourself", { name: button.el.innerText.trim() }), tone: "care" };
      }
      const form = button.el.closest("form") ?? windowOnTop() ?? workOn();
      const at = location.href;
      pressIt(button.el);
      if (!form) return ok(tell("saving"));
      const end = await settled(form, at);
      if (end.is === "wrong") {
        const where = end.box ? labelNear(end.box) || (end.box.closest("label") ?? (end.box as HTMLInputElement).labels?.[0])?.innerText.trim().split("\n")[0] || "" : "";
        // "Company is required" says already where.
        const told = end.why && plain(end.why).includes(plain(where));
        return miss(told ? tell("refused", { name: end.why }) : tell("notSaved", { name: [where, end.why].filter(Boolean).join(": ") || "…" }), { save: true });
      }
      opened = { id: "", turn: -1, form: null };
      shutting(at);
      if (end.is === "saved") {
        kept();
        workInLine(null);
      }
      return ok(tell(end.is === "saved" ? "saved" : "saving"), { done: true });
    }

    case "tell": {
      const who = personHere();
      const told = who && (await perform({ do: "answer", ask: { about: "contact", what: command.what, ...who } }, app, lang, state));
      // The record itself is open already.
      if (told && told.tone !== "miss") return told.card?.all && arrived(told.card.all.href) ? { ...told, card: { ...told.card, all: undefined } } : told;
      if (!who && !/\/\d+/.test(location.pathname)) return miss(tell("whose"));
      // Without the right to see customers, what this page shows is all there is.
      if (command.what === "address") return miss(tell("noneHere", { name: tell("address") }));
      const phone = command.what === "phone";
      const link = document.querySelector<HTMLElement>(`main a[href^="${phone ? "tel" : "mailto"}:"]`);
      const page = document.querySelector<HTMLElement>("main")?.innerText ?? "";
      const value = link?.innerText.trim() || (phone ? /\+?1?[ -]?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/ : /[\w.+-]+@[\w-]+\.[\w.]+/).exec(page)?.[0].trim();
      if (!value) return miss(tell("noneHere", { name: tell(command.what) }));
      const name = document.querySelector<HTMLElement>("main .record-name h1")?.innerText.trim();
      return ok(name ? `${name}: ${value}` : value);
    }
    case "guarded": {
      if (OUT.test(command.verb)) {
        const out = await door();
        if (!out) return { line: tell("guarded"), tone: "care" };
        pointAt(out.el);
        return { line: tell("yourself", { name: nameOf(out) }), tone: "care" };
      }
      const hit = findButton([...command.verb.split(" "), ...command.words], 0.55) ?? findButton(command.verb.split(" "), 0.5);
      if (hit) {
        pointAt(hit.el);
        return { line: tell("yourself", { name: nameOf(hit) }), tone: "care" };
      }
      return { line: tell("guarded"), tone: "care" };
    }
    case "helper":
      if (!app.helper) return miss(tell("noButton", { name: command.do }));
      // It would stand behind the window.
      if (windowOnTop()) return miss(tell("closeFirst"));
      app.helper();
      return ok(tell("opening", { name: tell("helpChat") }));
    case "ask":
      // The chat stands behind an open window. A form in it may hold work, so that one stays.
      if (top().matches("dialog,[role=dialog],[role=alertdialog]")) {
        if ([...top().querySelectorAll("form")].some((f) => f.querySelectorAll("input:not([type=hidden]),textarea,select,[role=combobox]").length > 2)) return miss(tell("closeFirst"));
        closeTop();
      }
      return ok(tell("asked"), { later: app.ask(command.question) });
    default:
      return ok("");
  }
}

/** Several things here have that name: ask which one. */
function whichOf(all: Press[], tell: T, lang: Lang, then = (name: string): Command => ({ do: "press", words: words(name), said: name, verb: true })): Outcome {
  return {
    line: tell("several"),
    tone: "care",
    choices: all.slice(0, 6).map((one) => ({ title: nameOf(one), heard: { command: then(nameOf(one)), lang, quick: false, free: false, sure: true } })),
  };
}

/**
 * "Call Maria", and no number is known. A card of that name on this page is opened; and when only the name was heard
 * wrong, the right one is asked for once more. Null: say what the answer was.
 */
async function callHere(ask: Ask, nobody: boolean, got: Figures, app: App, lang: Lang, state: State, tell: T): Promise<Outcome | null> {
  const row = got.rows[0] as { title?: string; phone?: string | null } | undefined;
  if (!nobody && (row?.phone || got.rows.some((r) => r.phone))) return null;
  const name = nobody ? ask.name! : (row?.title ?? ask.name!);
  const seen = entry(words(name));
  if (!seen || guarded(seen)) return null;
  const called = nameOf(seen);
  if (nobody && plain(called) !== plain(name)) return act({ do: "answer", ask: { ...ask, name: called } }, app, lang, state);
  if (seen.el.getAttribute("aria-expanded") === "true" || seen.el.closest("details")?.open) pointAt(seen.el);
  else pressIt(seen.el);
  return { line: tell("noPhoneHere", { name: called }), tone: "ok", asked: ask };
}

/** The filter of a list whose choices were just shown: it is no box of a form. */
let filter: Box | null = null;
async function filterBy(box: Box, said: string, app: App, tell: T): Promise<Outcome | null> {
  // The very words of a choice first: "Me" is one of them, and not a name.
  const option = box.el instanceof HTMLSelectElement ? [...box.el.options].find((o) => o.text.trim() === said) : undefined;
  if (option) write(box.el as HTMLSelectElement, option.value);
  const value = option ? said : await fill(box, toWords(said), said);
  if (value === null) return null;
  filter = null;
  // Filters with a button of their own wait for it. Only those: they have an address, and change nothing but the list.
  const page = filtered(box.el);
  if (page) app.go(page);
  return { line: tell("picked", { name: nameOfBox(box), value }), tone: "ok" };
}

/** Open the choices of a box, and say how to pick one. */
async function show(box: Box, tell: T, state: State, lang: Lang): Promise<Outcome> {
  const name = nameOfBox(box);
  if (box.el instanceof HTMLSelectElement) {
    // The browser opens these only for a finger or a mouse: show the choices here.
    goTo(box);
    const all = [...box.el.options].filter((o) => o.value && !o.disabled).slice(0, 40);
    filter = boxes().some((b) => b.el === box.el) ? null : box;
    return {
      line: tell("choose", { name }),
      tone: "ok",
      choices: all.map((o) => ({
        title: o.text.trim(),
        heard: {
          command: filter
            ? { do: "option", words: words(o.text), said: o.text.trim() }
            : { do: "fill", parts: [{ label: words(box.label), kind: box.kind, value: toWords(o.text), exact: o.text.trim() }] },
          lang,
          quick: false,
          free: false,
          sure: true,
        },
      })),
    };
  }
  const open = await openBox(box);
  return { line: tell(open ? (open.search ? "chooseSearch" : "choose") : "sayValue", { name }), tone: "ok", save: state.save };
}

const labelNear = (el: HTMLElement) => {
  const box = boxes().find((b) => b.el === el);
  return box ? nameOfBox(box) : "";
};

/** "Did you mean…?" Null when nothing comes close. */
export function suggest(said: string, app: App, lang: Lang): Outcome | null {
  const close = guesses(said, app.catalog, lang);
  if (!close.length) return null;
  const choices = close.map((g) => ({ title: g.make ? text(lang, "makeNew", { name: g.name }) : text(lang, "open", { name: g.name }), heard: g.heard }));
  return { line: text(lang, close.length > 1 ? "didYouMean" : "didYouMeanOne"), tone: "care", choices };
}

/** They asked for something their account cannot open: say that, not "I found nothing". */
export function barred(said: string, app: App, lang: Lang): Outcome | null {
  const h = app.all ? understand(said, app.all, lang) : null;
  const c = h?.command;
  const thing = c?.do === "create" ? c.what : c && "page" in c && typeof c.page === "object" ? c.page : null;
  if (!h || !thing || [...app.catalog.pages, ...app.catalog.creates].some((x) => x.href === thing.href)) return null;
  return { line: text(h.lang, c?.do === "create" ? "noAdd" : "noAccess", { name: thing.names[h.lang][0] ?? thing.names.en[0]! }), tone: "miss" };
}

/** "Click on Maria", and she is not on this page: on another page of this list, or a record somewhere else. */
async function further({ words: spoken, said }: { words: string[]; said: string }, app: App, tell: T, lang: Lang): Promise<Outcome | null> {
  const name = without(spoken) ?? spoken;
  const ours = teamName(name);
  if (name.length > 4 || !(ours || nameWords(toWords(name.join(" ")))) || (readScreen().busy && formNow()) || openChoices()) return null;
  const page = app.catalog.pages.find((p) => p.href === location.pathname);
  const list = page && app.catalog.lists.find((l) => l.page === page.id && l.search);
  const q = ours && page?.id === "staff" ? ours.join(" ") : name === spoken ? said : name.join(" ");
  if (page && list && (total() ?? 0) > rows().length && !new URLSearchParams(location.search).get("q")) {
    const href = list.search!(q);
    app.go(href);
    return openMatch(q, href, tell, page.names[lang][0] ?? page.names.en[0]!);
  }
  const found = (await app.find(q).catch(() => [])).filter((f) => f.href && name.every((w) => isSmall(w) || words(f.title).some((x) => alike(w, x) >= 0.85)));
  const team = app.catalog.pages.find((p) => p.id === "staff");
  if (!found.length && ours && team && !arrived(team.href)) {
    const search = app.catalog.lists.find((l) => l.page === team.id)?.search;
    const href = search ? search(ours.join(" ")) : team.href;
    const label = team.names[lang][0] ?? team.names.en[0]!;
    app.go(href);
    if (search) return openMatch(ours.join(" "), href, tell, label);
    const card = await until(() => (arrived(href) ? entry(ours) : null), SLOW);
    if (card) pressIt(card.el);
    return { line: tell("opening", { name: card ? nameOf(card) : label }), tone: "ok" };
  }
  if (!found.length) return null;
  if (found.length > 1) return { line: tell("several"), tone: "ok", choices: found.slice(0, 6) };
  app.go(found[0]!.href!);
  return { line: tell("opening", { name: found[0]!.title }), tone: "ok" };
}

async function find(said: string, app: App, tell: T, lang: Lang): Promise<Outcome> {
  // "Show me Madison's profile", on the page with the team.
  const ours = app.catalog.pages.some((p) => p.id === "staff" && arrived(p.href)) ? teamName(without(words(said)) ?? words(said)) : null;
  const q = ours?.join(" ") ?? said;
  // "Open Maria Lopez", and her card is right here.
  const here = readScreen().busy && formNow() ? null : entry(words(q), false);
  if (here && !guarded(here)) {
    pressIt(here.el);
    return { line: tell("opening", { name: nameOf(here) }), tone: "ok" };
  }
  // The list on this page has a search of its own.
  const box = readScreen().busy && formNow() ? null : searchBox();
  if (box && !app.catalog.lists.some((l) => l.search && app.catalog.pages.some((p) => p.id === l.page && p.href === location.pathname))) {
    const old = box.value;
    const had = lines()
      .map((r) => r.text)
      .join();
    write(box, q);
    await until(
      () =>
        lines()
          .map((r) => r.text)
          .join() !== had,
      2500,
    );
    await wait(250);
    const rest = lines().filter((r) => words(q).some((w) => plain(r.text).includes(w)));
    if (rest.length) return { line: tell("showing", { name: `“${q}” · ${rest.length}` }), tone: "ok" };
    write(box, old);
  }
  let found: Found[] = [];
  try {
    found = await app.find(q);
  } catch {
    return { line: tell("noSearch"), tone: "miss" };
  }
  const no = found.length ? null : barred(q, app, lang);
  if (no) return no;
  // Vendors and the like are not in the big search, but this list has its own.
  const page = found.length ? undefined : app.catalog.pages.find((p) => p.href === location.pathname);
  const list = page && app.catalog.lists.find((l) => l.page === page.id && l.search);
  if (page && list && location.search !== `?q=${encodeURIComponent(q)}`) {
    const href = list.search!(q);
    app.go(href);
    return openMatch(q, href, tell, page.names[lang][0] ?? page.names.en[0]!);
  }
  const heard = found.length ? null : entry(words(q));
  if (heard && !guarded(heard)) {
    pressIt(heard.el);
    return { line: tell("opening", { name: nameOf(heard) }), tone: "ok" };
  }
  const other = found.length ? null : await further({ words: words(q), said: q }, app, tell, lang);
  if (other) return other;
  if (!found.length) return suggest(q, app, lang) ?? { line: tell("notFound", { name: q }), tone: "miss" };
  const spoken = words(q);
  const exact = found.filter((f) => matchName(spoken, words(f.title)) >= 0.97);
  const only = found.length === 1 ? found[0]! : exact.length === 1 ? exact[0]! : null;
  if (only?.href) {
    app.go(only.href);
    return { line: tell("opening", { name: only.title }), tone: "ok" };
  }
  return { line: tell("several"), tone: "ok", choices: found.slice(0, 6) };
}

/** A search in a list, and only some of it. */
function both(search: string, only?: string): string {
  if (!only) return search;
  const to = new URL(search, location.href);
  const part = new URL(only, location.href);
  if (part.pathname !== to.pathname) return search;
  part.searchParams.forEach((value, key) => to.searchParams.set(key, value));
  return to.pathname + to.search;
}

/** After a search in a list: one match opens by itself. */
async function openMatch(q: string, href: string, tell: T, name: string, some = false): Promise<Outcome> {
  if (!(await until(() => arrived(href), SLOW))) return { line: tell("searched", { list: name, name: q }), tone: "ok" };
  await wait(60);
  const need = words(q);
  const list = rows();
  const fits = list.filter((r) => need.some((w) => words(r.text).some((x) => x.startsWith(w.slice(0, 5)))));
  if (list.length === 1 && fits.length === 1) {
    await openLine(fits[0]!);
    return { line: tell("opening", { name: fits[0]!.name || q }), tone: "ok" };
  }
  if (!list.length) return { line: tell(some ? "noneOf" : "notFound", { name: q }), tone: "miss" };
  const choices = list.slice(0, 6).flatMap((r) => (r.link?.getAttribute("href") ? [{ title: r.name, detail: besides(r), href: r.link.getAttribute("href")! }] : []));
  return { line: tell("matches", { count: total() ?? list.length, name: q }), tone: "ok", choices: choices.length > 1 ? choices : undefined };
}
