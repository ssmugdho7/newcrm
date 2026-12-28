/**
 * Voice commands, part 10: change, finish and delete records that exist. It uses the CRM's own
 * buttons and windows, so its rules and rights stay the same. Deleting only opens the CRM's question:
 * "yes, delete it" or a tap answers it. A password is always typed by the person.
 */
import type { App, Outcome, T } from "./act";
import type { Part } from "./fields";
import { fillAll, filled } from "./fill";
import {
  arrived,
  boxes,
  buttons,
  fill,
  formOpen,
  goTo,
  guarded,
  inMenu,
  inRow,
  inRowMenu,
  labels,
  lines,
  menus,
  missing,
  nameOf,
  nameOfBox,
  openLine,
  pointAt,
  pressable,
  pressIt,
  settled,
  shown,
  top,
  unsaved,
  until,
  wait,
  windowOnTop,
  lineAtWork,
  workInLine,
  write,
  type Box,
  type Press,
  type Row,
} from "./hands";
import { ways } from "./fields";
import { WHERE, type RecordCommand, type Target } from "./records";
import type { Command, Heard } from "./understand";
import { matchName, plain, words, type Lang, type Word } from "./words";

const EDIT = /^(edit|rename|editar|renombrar)\b/;
const DELETE = /^(delete|remove|erase|revoke|eliminar|borrar|quitar|revocar)\b/;
const heard = (command: Command, lang: Lang): Heard => ({ command, lang, quick: false, free: false, sure: true });
/** The record's own buttons, not those in the rows of a list. */
const own = () => buttons(top()).filter((b) => !inRow(b.el));
const open = formOpen;
/** The server makes the next page first, so it can take a while. */
const SLOW = 12_000;

/** Open the record in a row and wait until it is there. */
async function openRow(row: Row): Promise<boolean> {
  const from = location.href;
  const before = top();
  const tools = () => own().filter((b) => EDIT.test(plain(b.text)) || DELETE.test(plain(b.text))).length;
  const had = tools();
  if (!(await openLine(row))) return false;
  // A folder opens on the same page: its own buttons come up.
  const there = await until(() => location.href !== from || (top() !== before && windowOnTop()) || tools() > had, SLOW);
  await wait(80);
  return Boolean(there);
}

/** The row or the record that was meant; or what to say when it is not clear. */
async function locate(target: Target, app: App, tell: T, lang: Lang, again: (t: Target) => Command): Promise<Row | "here" | Outcome> {
  const { href } = target;
  if (href) {
    if (!arrived(href)) {
      if (unsaved()) return { line: tell("closeFirst"), tone: "miss" };
      app.go(href);
      if (!(await until(() => arrived(href), SLOW))) return { line: tell("noRow"), tone: "miss" };
      await wait(80);
    }
    if (target.row) {
      const name = words(target.row);
      const row = await until(() => lines().find((r) => matchName(name, words(r.name)) >= 0.97) ?? lines().find((r) => matchName(name, words(r.text)) > 0.6), SLOW);
      return row ?? { line: tell("notFound", { name: target.row }), tone: "miss" };
    }
    return "here";
  }
  if (target.n) return lines().at(target.n > 0 ? target.n - 1 : -1) ?? { line: tell("noRow"), tone: "miss" };
  if (!target.q) return "here";
  const q = words(target.q);
  /** The one row with this name, or the question which one. */
  const among = (all: Row[]): Row | Outcome | null => {
    const named = all.filter((r) => matchName(q, words(r.text)) > 0);
    const exact = named.filter((r) => matchName(q, words(r.name)) >= 0.97);
    if (exact.length === 1 || named.length === 1) return exact.length === 1 ? exact[0]! : named[0]!;
    if (!named.length) return null;
    return {
      line: tell("several"),
      tone: "care",
      choices: named.slice(0, 6).map((r) => ({ title: r.name || r.text.slice(0, 60), detail: r.text.slice(0, 80), heard: heard(again({ n: all.indexOf(r) + 1 }), lang) })),
    };
  };
  const page = target.page ? app.catalog.pages.find((p) => p.names.en.some((n) => matchName(words(target.page!), words(n)) >= 0.9)) : undefined;
  const here = !page || location.pathname === page.href.split("?")[0] ? among(lines()) : null;
  if (here) return here;
  // On a calendar, a board or in folders it is no row, but something to press.
  const line = (b: Press) => plain((b.title ?? b.el.innerText ?? "").trim().split("\n")[0]!);
  const cards = !page || location.pathname === page.href.split("?")[0] ? pressable().filter((b) => !inRow(b.el) && !b.el.matches("[role=tab],[role=radio]") && b.el.closest("main") && matchName(q, words(line(b))) >= 0.95) : [];
  const cardRow = (b: Press): Row => ({ el: b.el, link: b.el, menu: null, text: b.text, name: nameOf(b) });
  if (cards.length === 1) return cardRow(cards[0]!);
  if (cards.length > 1 && target.card) return cardRow(cards[target.card - 1]!);
  if (cards.length > 1)
    return {
      line: tell("several"),
      tone: "care",
      choices: cards
        .slice(0, 6)
        .map((b, i) => ({
          title: nameOf(b),
          detail: b.el.closest<HTMLElement>("[aria-label]:not(button)")?.getAttribute("aria-label") ?? undefined,
          heard: heard(again({ ...target, card: i + 1 }), lang),
        })),
    };
  if (unsaved()) return { line: tell("closeFirst"), tone: "miss" };
  // "The invoice of Martinez": look in that list.
  const search = page && app.catalog.lists.find((l) => l.page === page.id)?.search?.(target.q);
  if (search) {
    app.go(search);
    if (await until(() => arrived(search), SLOW)) await wait(80);
    return among(lines()) ?? { line: tell("notFound", { name: target.q }), tone: "miss" };
  }
  const list = (await app.find(target.q, true).catch(() => [])).filter((f) => f.href);
  if (!list.length) return { line: tell("notFound", { name: target.q }), tone: "miss" };
  const right = list.filter((f) => matchName(q, words(f.title)) >= 0.97);
  const only = list.length === 1 ? list[0]! : right.length === 1 ? right[0]! : null;
  if (only) return locate({ href: only.href, row: only.row }, app, tell, lang, again);
  return {
    line: tell("several"),
    tone: "care",
    choices: list.slice(0, 6).map((f) => ({ title: f.title, detail: f.detail, heard: heard(again({ href: f.href, row: f.row }), lang) })),
  };
}
const isRow = (x: Row | "here" | Outcome): x is Row => typeof x === "object" && "el" in x;

/* ------------------------------------------------------------------ change */

const editButton = () => {
  const list = own().map((b) => ({ b, t: plain(b.text) }));
  return (
    list.find(({ t }) => /^(edit|editar)$/.test(t)) ??
    list.find(
      ({ t }) => EDIT.test(t) && t.split(" ").length <= 3 && !/(guidance|template|columns|filter|tags?|etiquetas?|notes?|notas?|comments?|comentarios?|photos?|fotos?|logo|dashboard|layout)\b/.test(t),
    ) ??
    list.find(({ t }) => /^(profile|perfil)$/.test(t))
  )?.b;
};
const keeps = () => own().some((b) => /^(save|guardar)\b/.test(plain(b.text)) && b.el instanceof HTMLButtonElement);
/** `fresh`: the page was opened just now and may still be loading. */
async function openEdit(fresh = false): Promise<boolean> {
  const button = editButton() ?? (fresh && !open() ? await until(() => editButton() ?? (keeps() ? "keeps" : null), 2500) : null);
  // Changed on the page itself, like the questions of a survey.
  if (button === "keeps" || (!button && open())) return true;
  const press = button ?? (await firstMenu((t) => EDIT.test(t)));
  if (!press) return false;
  // "Edit task" folds open and shut: open is what they want.
  if (press.el.matches("summary") && press.el.closest("details")?.open) return open();
  const from = location.href;
  const before = top();
  const count = labels().length;
  pressIt(press.el);
  await until(() => (location.href !== from || top() !== before || labels().length !== count) && open(), SLOW);
  await wait(80);
  return open();
}
/** A line in one of the record's own menus ("More"). */
export async function firstMenu(is: (text: string) => boolean): Promise<Press | null> {
  for (const menu of menus()) {
    const hit = await inMenu(menu, is);
    if (hit) return hit;
  }
  return null;
}
/** The same by several names, the best one first. */
export async function bestInMenus(names: RegExp[]): Promise<Press | null> {
  const seen: string[] = [];
  await firstMenu((t) => !seen.push(t));
  const name = names.map((is) => seen.find((t) => is.test(t))).find((t) => t !== undefined);
  return name === undefined ? null : firstMenu((t) => t === name);
}

/** Open the form for changing it. What to say, when that does not work. */
export async function openIt(target: Target, app: App, tell: T, lang: Lang, again: (t: Target) => Command): Promise<Outcome | null> {
  // "Change the status to finished", where the box is already here.
  const at = await locate(target, app, tell, lang, again);
  workInLine(null);
  if (isRow(at)) {
    // Its boxes stand on the line itself.
    const line = at.el.matches(".option-list > li") && at.el.querySelector("form");
    // Or in the part that folds out under its name.
    const fold = at.el.closest("details") ?? at.el.querySelector("details");
    const item = line ? null : await inRowMenu(at, (t) => EDIT.test(t));
    if (!item && fold?.querySelector("form")) {
      fold.open = true;
      await wait(120);
      workInLine(fold);
    } else if (line) workInLine(at.el);
    else if (item) {
      const from = location.href;
      const before = windowOnTop();
      const old = new Set(boxes().map((b) => b.el));
      const count = old.size;
      pressIt(item.el);
      // A page of its own, a window, or a box right in the row.
      await until(() => ((location.href !== from || windowOnTop() !== before) && open()) || boxes().length > count, SLOW);
      await wait(80);
      // Its boxes came up in the row: those are meant now, not the form for a new one.
      const fresh = boxes().find((b) => !old.has(b.el))?.el;
      if (fresh && location.href === from && windowOnTop() === before) workInLine(fresh.closest("form"));
    } else if (!(await openRow(at)) || !(await openEdit(true))) return { line: tell("noEdit"), tone: "miss" };
  } else if (at !== "here") return at;
  else if (!(await openEdit(Boolean(target.href ?? target.q))))
    return { line: tell(lines().length > 1 && !/\/\d+(\/|$)/.test(location.pathname) ? "whichOne" : "noEdit"), tone: "miss" };
  return null;
}

export async function edit(target: Target, parts: Part[], app: App, tell: T, lang: Lang): Promise<Outcome> {
  // Their work is on the screen: it is about that form, and nothing else opens over it.
  if (!target.n && !target.q && !target.href && parts.length && unsaved()) return filled(await fillAll(parts), tell);
  const no = await openIt(target, app, tell, lang, (t) => ({ do: "edit", target: t, parts }));
  if (no) return no;
  if (!parts.length) {
    // One box right in the row: what comes next goes in there.
    const line = lineAtWork();
    const only = line ? boxes().filter((b) => line.contains(b.el)) : [];
    if (only[0]) goTo(only[0]);
    if (only.length !== 1) return { line: tell("sayChange"), tone: "ok" };
    return { line: tell("sayValue", { name: nameOfBox(only[0]!) }), tone: "ok" };
  }
  return filled(await fillAll(parts, true), tell, undefined, true);
}

/* ------------------------------------------------------------------ delete */

/** These always ask in a window of their own; other small crosses do it at once. */
const asks = (el: HTMLElement) => el.matches(".danger,.danger-text,.menu-item");
const confirmation = (w: HTMLElement) => w.querySelector<HTMLInputElement>("input[name=confirmation]");
const question = () => {
  const w = windowOnTop();
  return w?.matches("dialog.delete-dialog") && confirmation(w) ? w : null;
};

export const deletes = (press: Press) => DELETE.test(plain(press.text));
/** `button`: exactly the one they named. */
export async function remove(command: Extract<RecordCommand, { do: "delete" }>, app: App, tell: T, lang: Lang, button?: Press): Promise<Outcome> {
  const { target } = command;
  const open = question();
  if (open) return { line: tell("sayDelete"), tone: "care" };
  let press: Press | null = button ?? null;
  // "Delete the comment", "remove item 1": exactly a button here.
  if (!press && command.words.length && !target.n) press = own().find((b) => DELETE.test(plain(b.text)) && ways(command.words).some((w) => matchName(w, words(b.text).slice(1)) >= 0.9)) ?? null;
  if (!press) {
    const at = await locate(target, app, tell, lang, (t) => ({ ...command, target: t, words: [] }));
    if (isRow(at)) {
      press = await inRowMenu(at, (t) => DELETE.test(t));
      // It is deleted where it is opened.
      if (!press && !(await openRow(at))) {
        const item = await inRowMenu(at, (t) => EDIT.test(t));
        const from = location.href;
        if (item) pressIt(item.el);
        if (!item || !(await until(() => location.href !== from && formOpen(), SLOW))) return { line: tell("noDelete"), tone: "miss" };
        await wait(80);
      }
    } else if (at !== "here") return at;
  }
  // Its own menu first: a loose "Delete" on the page can be the one of a note.
  press ??= (await firstMenu((t) => /^(delete|revoke|eliminar|borrar|revocar)\b/.test(t))) ?? own().find((b) => /^(delete|revoke|eliminar|revocar)( \S+)?$/.test(plain(b.text)) && asks(b.el)) ?? null;
  if (!press) return { line: tell(lines().length > 1 ? "whichOne" : "noDelete"), tone: "miss" };
  const { el } = press;
  if (!asks(el)) {
    // This one does not ask by itself, so the voice asks.
    pointAt(el);
    return {
      line: tell("askDelete", { name: nameOf(press) }),
      tone: "care",
      agree: async () => {
        if (!el.isConnected) return { line: tell("noDelete"), tone: "miss" };
        pressIt(el);
        const end = await until(() => (question() ? "asks" : !el.isConnected || !shown(el) ? "gone" : null), 5000);
        return end === "asks" ? { line: tell("sayDelete"), tone: "care" } : { line: tell(end ? "deleted" : "fine"), tone: "ok" };
      },
    };
  }
  pressIt(el);
  const w = await until(question, 6000);
  if (!w) return { line: tell(windowOnTop() ? "lookWindow" : "noDelete"), tone: windowOnTop() ? "care" : "miss" };
  const title = w.querySelector<HTMLElement>("h2")?.innerText.trim() ?? "";
  return { line: `${title} ${tell("sayDelete")}`.trim(), tone: "care" };
}

/** "Yes, delete it." */
export async function agree(tell: T, own?: () => Promise<Outcome>): Promise<Outcome> {
  if (own) return own();
  const w = question();
  if (!w) return { line: tell("yesWhat"), tone: "miss" };
  write(confirmation(w)!, "DELETE");
  const button = await until(() => [...w.querySelectorAll<HTMLButtonElement>("button[type=submit]")].find((b) => shown(b) && !b.disabled), 1000);
  if (!button) return { line: tell("lookWindow"), tone: "care" };
  const secret = w.querySelector<HTMLInputElement>("input[type=password]");
  if (secret) {
    pointAt(button);
    secret.focus();
    return { line: tell("typeSecret", { name: button.innerText.trim() }), tone: "care" };
  }
  const from = location.href;
  pressIt(button);
  const end = await settled(w.querySelector("form"), from);
  if (end.is === "wrong") return { line: end.why || tell("lookWindow"), tone: "care" };
  return end.is === "saved" ? { line: tell("deleted"), tone: "ok", done: true } : { line: tell("lookWindow"), tone: "care" };
}
export const asking = question;

/* ------------------------------------------------------------------ finish, reopen, another status */

const DONE = [["complete"], ["completed"], ["finished"], ["finish"], ["done"], ["close"], ["resolved"]];
/** What an open one may be called; the first that is there. */
const AGAIN = [
  ["reopened"],
  ["open"],
  ["abierto"],
  ["abierta"],
  ["in", "progress"],
  ["en", "progreso"],
  ["en", "curso"],
  ["active"],
  ["activo"],
  ["not", "started"],
  ["sin", "empezar"],
  ["no", "iniciada"],
];
/** The window on top is a form for a new record, or one with changes that are not saved. */
const writing = () => unsaved() || /^(new|add|edit|create|nuev[oa]|agregar|anadir|editar|crear)\b/.test(plain(windowOnTop()?.querySelector<HTMLElement>("h1,h2,h3")?.innerText ?? ""));
/** Null for "close the lead": it has no such state, so it is about the window it is in. */
export async function mark(command: Extract<RecordCommand, { do: "mark" }>, app: App, tell: T, lang: Lang): Promise<Outcome | null> {
  const closes = command.words[0] === "closed";
  if (closes && !command.target.q && !command.target.n && writing()) return null;
  const at = await locate(command.target, app, tell, lang, (t) => ({ ...command, target: t }));
  if (at !== "here" && !isRow(at)) return at;
  const finishes = /^(complete|completed|done|finished|completo|completa|completad[oa]|terminad[oa]|terminar|hech[oa]|list[oa])$/.test(command.words[0]!);
  const states = [...ways(command.words), ...(finishes || closes ? DONE : []), ...(command.words[0] === "reopen" ? AGAIN : [])];
  const is = (text: string) => {
    const name = words(text.replace(/\s+\d+$/, "")).filter((w) => !["mark", "as", "set", "to", "marcar", "marca", "como"].includes(w));
    return states.some((s) => s.join(" ") === name.join(" "));
  };
  /** The cross of a window is no state. */
  const cross = (b: Press) => /^(close|cerrar)$/.test(plain(b.text)) && Boolean(windowOnTop()?.contains(b.el));
  if (isRow(at)) {
    // Most lists have the status right in the row.
    const list = [...at.el.querySelectorAll<HTMLSelectElement>("select")].find((x) => shown(x) && !x.disabled && /^(status|estado|move|mover)\b/.test(plain(x.getAttribute("aria-label") ?? "")));
    // A to-do or a reminder has a tick in front of it.
    const tick = finishes
      ? [...at.el.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].find((x) => shown(x) && !x.checked && /^(mark|marcar)\b/.test(plain(x.getAttribute("aria-label") ?? "")))
      : undefined;
    if (tick) {
      const name = tick.getAttribute("aria-label")!;
      tick.click();
      return { line: `${name} ✓`, tone: "ok" };
    }
    const done = list && (await choose({ el: list, label: at.name, name: "", section: "", required: false }, states));
    if (done) return instant(list, `${at.name ? `${at.name}: ` : ""}${done}.`);
    if (!(await openRow(at))) return { line: tell("noRow"), tone: "miss" };
  }
  // An invoice is paid once its payment is written down: open that form.
  if (/^(paid|pagad[oa])$/.test(command.words[0]!)) {
    const pays = (text: string) => /^(record|add|enter|register|registrar|agregar|anadir) (a |an |un |the |el )?(payment|pago)$/.test(plain(text));
    const pay = own().find((b) => pays(b.text) && !b.el.closest("form")) ?? (await firstMenu(pays));
    if (pay) {
      const count = boxes().length;
      const layer = top();
      pressIt(pay.el);
      await until(() => (top() !== layer || boxes().length > count) && open(), 4000);
      await wait(80);
      if (open()) {
        // The next words are the amount, or about this form.
        const amount = boxes().find((b) => b.kind === "amount");
        if (amount) goTo(amount);
        return { line: tell("payForm"), tone: "ok", save: !missing().length };
      }
    }
  }
  // Its status is a list on the page: that says exactly what was asked.
  const box = boxes().find((b) => b.kind === "status" && !inRow(b.el)) ?? null;
  const button = own().find((b) => is(b.text) && !cross(b) && b.el.getAttribute("role") !== "tab" && !b.el.matches("[role=combobox]")) ?? null;
  const press = button ?? (box ? null : await firstMenu(is));
  if (press) {
    if (guarded(press)) {
      pointAt(press.el);
      return { line: tell("yourself", { name: nameOf(press) }), tone: "care" };
    }
    const before = windowOnTop();
    pressIt(press.el);
    // "Won" first asks for the day and the amount.
    const w = await until(() => (windowOnTop() !== before ? windowOnTop() : null), 500);
    return { line: `${nameOf(press)} ✓${w ? ` ${tell("saySave")}` : ""}`, tone: "ok", save: w !== null };
  }
  const done = box && (await choose(box, states));
  if (done) return instant(box.el, `${box.label}: ${done}.`);
  if (closes && at === "here" && windowOnTop()) return null;
  // A form without a status: what is written in it stays.
  if (at === "here" && writing()) return filled(await fillAll([{ label: ["status"], kind: "status", value: command.words.map((w): Word => ({ o: w, n: w })) }]), tell);
  // On the form for changing it: the first of these that is in the list.
  const status = (state: string[]): Part[] => [{ label: ["status"], kind: "status", value: state.map((w): Word => ({ o: w, n: w })) }];
  const form = await edit({}, [], app, tell, lang);
  if (form.tone !== "ok") return form;
  for (const state of states) {
    const tried = await fillAll(status(state), true);
    if (tried.done.length) return filled(tried, tell);
    if (tried.missed.some((m) => m.none)) break;
  }
  return filled(await fillAll(status(command.words), true), tell);
}

async function choose(box: Box, states: string[][]): Promise<string | null> {
  for (const state of states) {
    const done = await fill(
      box,
      state.map((w) => ({ o: w, n: w })),
    );
    if (done) return done;
  }
  return null;
}
/** These lists save by themselves, and say so when that did not work. */
async function instant(el: HTMLElement, line: string): Promise<Outcome> {
  await wait(60);
  await until(() => !(el as HTMLSelectElement).disabled, 8000);
  const wrong = el.closest(".status-form")?.querySelector<HTMLElement>(".field-error");
  return wrong ? { line: wrong.innerText.trim(), tone: "miss" } : { line, tone: "ok" };
}

/** "Log me out": the button for it, under the menu. A person has to press it. */
export async function door(): Promise<Press | null> {
  const nav = document.querySelector<HTMLElement>(".topbar .menu-button[aria-expanded=false]");
  // On a phone the menu is folded away.
  if (nav && shown(nav)) {
    nav.click();
    await wait(350);
  }
  return buttons(document).find((b) => /^(log ?out|sign out|cerrar sesion|salir)$/.test(plain(b.text))) ?? null;
}

/* ------------------------------------------------------------------ add something to this page */

export async function add(command: Extract<RecordCommand, { do: "add" }>, tell: T): Promise<Outcome> {
  const names = new Set(command.words);
  const bare = (b: Press) => words(b.text).filter((w) => !/^\d+$/.test(w) && !WHERE.has(w));
  const isNew = (b: Press) => {
    const [first, ...rest] = bare(b);
    // Only "Add", in the block that is headed "Reminders".
    if (!rest.length && /^(add|agregar|anadir)$/.test(first ?? "")) return names.has(words(b.el.closest("header")?.querySelector("h2,h3")?.textContent ?? "").join(" "));
    return (
      /^(new|add|create|log|set|write|upload|schedule|record|nuevo|nueva|agregar|anadir|crear|registrar|subir|escribir|programar)$/.test(first ?? "") &&
      names.has(rest.filter((w) => !["a", "an", "un", "una", "the", "at", "al"].includes(w)).join(" "))
    );
  };
  let button = (command.there ? await until(() => own().findLast(isNew), 5000) : own().findLast(isNew)) ?? undefined;
  if (!button) {
    const tab = own().find((b) => names.has(bare(b).join(" ")));
    if (!tab) return { line: tell("noButton", { name: command.said }), tone: "miss" };
    const old = new Set(boxes().map((b) => b.el));
    pressIt(tab.el);
    button = (await until(() => own().find(isNew) ?? boxes().find((b) => b.el instanceof HTMLTextAreaElement && shown(b.el) && !old.has(b.el)), SLOW)) as Press | undefined;
    if (button && !("text" in button)) button = undefined;
  }
  let line: string[] = [];
  let opened = false;
  // "Add note" under the place to write is the save button, not the way in.
  const form = button?.el.closest("form");
  /** It folds open and shut: open is what they want. */
  const unfolded = button?.el.matches("summary") && button.el.closest("details")?.open;
  if (button && !unfolded && !(form && (button.el as HTMLButtonElement).type === "submit" && form.querySelector("textarea,input:not([type=hidden]),[contenteditable=true]"))) {
    const before = boxes().map((b) => b.el);
    const layer = top();
    if (guarded(button)) {
      pointAt(button.el);
      return { line: tell("yourself", { name: nameOf(button) }), tone: "care" };
    }
    const from = location.href;
    pressIt(button.el);
    const at = performance.now();
    // "New report" only empties the form that is here already.
    await until(() => top() !== layer || location.href !== from || boxes().length > before.length || (open() && performance.now() - at > 900 && before.length > 1), SLOW);
    await wait(80);
    // The page's own boxes may still be coming in: words go nowhere before there is a place for them.
    if (command.parts.some((p) => p.kind === "notes"))
      await until(() => boxes().some((b) => (b.kind === "title" && b.required) || b.el instanceof HTMLTextAreaElement || b.el.isContentEditable), 3000);
    // Here the form for a note is a page of its own.
    opened = top() !== layer || location.href !== from;
    // Another line on the same form: its first box is next.
    const fresh = top() === layer ? boxes().find((b) => !before.includes(b.el)) : undefined;
    if (fresh && /\d$/.test(fresh.section)) line = words(fresh.section);
    if (fresh && !command.lead.length && !command.parts.length) {
      goTo(fresh);
      return { line: tell("sayValue", { name: nameOfBox(fresh) }), tone: "ok" };
    }
  }
  let parts: Part[] = command.lead.length ? [{ label: ["name"], kind: "name", value: command.lead }, ...command.parts] : command.parts;
  // "Add a note call back on Monday", and the window that opened asks for a title first: those words are its title.
  if (opened && boxes().some((b) => b.kind === "title" && b.required))
    parts = parts.map((p) => (p.kind === "notes" && p.label[0] === "note" ? { ...p, label: ["title"], kind: "title" } : p));
  // "Add another item gutters price 300": into the new line, not into the first one.
  if (line.length) for (const part of parts) Object.assign(part, { in: line, ...(part.kind === "name" ? { label: ["description"], kind: "description" } : {}) });
  return parts.length ? filled(await fillAll(parts, true), tell) : { line: tell("newRecord", { name: command.said }), tone: "ok" };
}
