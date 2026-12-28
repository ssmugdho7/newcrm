/**
 * Voice commands, part 27: "change Alex's phone number to…", done. It finds the record or the setting, opens its own
 * form, fills in the box with that name and asks whether to save. Nothing is saved before "yes".
 */
import type { App, Found, Outcome, T } from "./act";
import type { AlterCommand, Try } from "./alter";
import { openIt } from "./change";
import { kindOf, type Part } from "./fields";
import { fillAll, filled } from "./fill";
import { boxes, buttons, findBox, formOpen, lines, main, nameOfBox, pressIt, shown, shows, top, unsaved, until, wait, windowOnTop, type Box } from "./hands";
import { isLabel, otherNames, settingsFor, type Setting } from "./labels";
import type { Target } from "./records";
import { closeTop } from "./hands";
import type { Command, Heard } from "./understand";
import { alike, matchName, say, words, type Lang } from "./words";

const SLOW = 12_000;
/** From here on it is the box that was meant, and no guess. */
const SURE = 0.75;
const part = (t: Try): Part => {
  const kind = kindOf(t.field.join(" "));
  return { label: t.field, ...(kind ? { kind } : {}), value: t.value };
};
const SWITCHED =
  /^(yes|no|on|off|true|false|enabled|disabled|active|inactive|checked|unchecked|si|activad[oa]|desactivad[oa]|activ[oa]|inactiv[oa]|encendid[oa]|apagad[oa]|verdadero|falso)$/;
const boxOf = (t: Try): Box | null => {
  // "7777" is nothing for a box to tick.
  const said = t.value.map((w) => w.n).join(" ");
  const list = SWITCHED.test(said) ? boxes() : boxes().filter((b) => !b.el.matches("[role=switch],[role=checkbox],[type=checkbox]"));
  const box = findBox(part(t), list, SURE);
  return box && t.whole && !t.field.every((w) => words(`${box.label} ${box.name}`).some((x) => alike(w, x) >= 0.85)) ? null : box;
};
/** All the words of the name are in it. */
const named = (who: string, text: string) => matchName(words(who), words(text)) >= 0.7;
/** The record on the screen, or in the open form, is theirs. */
function about(who: string): boolean {
  const layer = windowOnTop();
  const title = (layer ?? main()).querySelector<HTMLElement>(layer ? "h1,h2,h3" : "h1")?.innerText ?? "";
  if (named(who, title)) return true;
  return (
    formOpen() &&
    named(
      who,
      boxes()
        .filter((b) => ["first", "last", "name", "company", "title"].includes(b.kind ?? ""))
        .map(shows)
        .join(" "),
    )
  );
}
/** It is about another record than the one somebody is working on. */
export const elsewhere = (c: AlterCommand) => !c.tries.some((t) => (t.who ? about(t.who) : !t.place) && formOpen() && boxOf(t));

/** A list that saves as soon as something is chosen. */
const atOnce = ({ el }: Box) => el.closest(".status-form") !== null;

/** On the form that is open now; its other tabs are looked through as well. Null: no such box. */
async function fillIn(t: Try, more: Part[], tell: T, patience = 1500): Promise<Outcome | null> {
  if (!(await until(() => boxOf(t), patience))) {
    const root = top();
    const tabs = buttons(root).filter(
      (b) => b.el.matches("[role=tab],[role=radio]") && shown(b.el) && (windowOnTop() ? root : (boxes()[0]?.el.closest("form") ?? root)).contains(b.el),
    );
    const first = tabs.find((b) => b.el.matches("[aria-selected=true],[aria-checked=true]"));
    let found = false;
    for (const tab of tabs) {
      if (tab === first || !tab.el.matches("[role=tab]")) continue;
      pressIt(tab.el);
      await wait(180);
      if ((found = Boolean(boxOf(t)))) break;
    }
    if (!found) {
      if (first?.el.isConnected && tabs.length > 1) pressIt(first.el);
      return null;
    }
  }
  const box = boxOf(t)!;
  if (atOnce(box)) {
    const name = nameOfBox(box);
    return {
      line: `${name.charAt(0).toUpperCase()}${name.slice(1)}: ${say(t.value)}. ${tell("askSave")}`,
      tone: "ok",
      save: true,
      doIt: async () => {
        const out = filled(await fillAll([part(t), ...more], true), tell);
        return out.tone === "ok" ? { line: tell("saved"), tone: "ok", done: true } : out;
      },
    };
  }
  return filled(await fillAll([part(t), ...more], true), tell, undefined, true);
}

/** Boxes only some records have: with several of that name, it is the one that has it. */
const ONLY: Array<[pages: string[], boxes: string]> = [
  [["payroll"], "salary,pay rate,pay,wage"],
  [["staff"], "hourly rate,weekly capacity,role,department,administrator,email signature,facebook,linkedin,last name,first name"],
  [["fleet"], "license plate,odometer,vin,driver,fuel type,registration,insurance ends"],
  [["taxes"], "tax rate"],
  [["items", "purchase_items"], "price,unit price"],
];
const onlyIn = (field: string[]) => {
  const names = [field.join(" "), ...otherNames(field)];
  return ONLY.find(([, list]) => list.split(",").some((x) => x === names[0])) ?? ONLY.find(([, list]) => list.split(",").some((x) => names.includes(x)));
};

/** The records with that name. */
async function look(who: string, t: Try, app: App): Promise<Found[]> {
  // A search needs two characters: "invoice 7".
  const ask = async (name: string) => (await app.find(/^\d$/.test(name) ? `0${name}` : name, true).catch(() => [])).filter((f) => f.href);
  let all = await ask(who);
  // "Alexs phone", as it is written down without the mark.
  if (!all.length && /s$/i.test(who)) all = await ask((who = who.slice(0, -1)));
  const kind = t.kind?.id;
  if (kind) all = all.filter((f) => f.page === kind);
  // Invoices are found by the name of their customer, too. That name is not theirs.
  const own = all.filter((f) => named(who, f.title) || (/^\d+$/.test(who) && new RegExp(`(^|\\D)0*${who}(\\D|$)`).test(f.title)));
  if (own.length) all = own;
  const only = kind ? null : onlyIn(t.field);
  const right = only ? all.filter((f) => only[0].includes(f.page ?? "")) : [];
  if (right.length) all = right;
  const exact = all.filter((f) => matchName(words(who), words(f.title)) >= 0.97);
  return exact.length ? exact : all;
}
/** A list without a search on the server: its page, looked through for that name. */
async function onPage(href: string, who: string, app: App): Promise<Target | null> {
  const at = `${href}${href.includes("?") ? "&" : "?"}q=${encodeURIComponent(who)}`;
  if (unsaved()) return null;
  const from = location.href;
  app.go(at);
  await until(() => location.href !== from, 3000);
  const numbered = /^\d+$/.test(who) ? new RegExp(`(^|[^\\d.,:/-])(\\w+-)?0*${who}($|[^\\d.,:/-])`) : null;
  const row = await until(
    () => (numbered ? lines().find((r) => numbered.test(r.name)) : (lines().find((r) => named(who, r.name)) ?? lines().find((r) => named(who, r.text)))),
    4000,
  );
  return row ? { href: at, row: named(who, row.name) ? row.name : who } : null;
}

export async function alter(c: AlterCommand, app: App, tell: T, lang: Lang): Promise<Outcome | null> {
  /** What to say when nothing comes of it: the first thing that went wrong with a clear reading. */
  let problem: Outcome | null = null;
  /** The record is there, only not that box: no other reading is better. */
  let found = false;
  const failed = (line: string) => void (problem ??= { line, tone: "miss" });
  const heard = (t: Try): Heard => ({ command: { ...c, tries: [t], or: undefined }, lang, quick: false, free: false, sure: true });
  const again =
    (t: Try) =>
    (target: Target): Command => ({ ...c, or: undefined, tries: [{ ...t, at: { href: target.href ?? location.href, row: target.row } }] });

  /** Open the form of this record and fill it in. Null: it has no such box. */
  const change = async (t: Try, target: Target, name: string): Promise<Outcome | null> => {
    const layer = windowOnTop();
    const no = await openIt(target, app, tell, lang, again(t));
    if (no?.choices) return no;
    // Some are changed on their own page, without a form.
    const done = await fillIn(t, c.more, tell, no ? 300 : 1500);
    if (done) return done;
    if (!no && windowOnTop() !== layer && !unsaved()) {
      closeTop();
      // Beside the form there may be lists on the page itself: the priority of a ticket.
      const beside = (await until(() => windowOnTop() === layer, 1500)) && (await fillIn(t, c.more, tell, 200));
      if (beside) return beside;
    }
    if (t.who && !t.loose) found = true;
    failed(no ? no.line : tell("noBoxOf", { name, box: t.field.join(" ") }));
    return null;
  };
  /** `drop`: words before the name may say what it is, and no rule knew them. */
  const person = async (t: Try, drop = true): Promise<Outcome | null> => {
    const who = t.who!;
    if (t.at) return change(t, t.at, who);
    if (about(who)) {
      const here = (formOpen() && (await fillIn(t, c.more, tell, 0))) || (unsaved() ? null : await change(t, {}, who));
      if (here) return here;
      problem = null;
    }
    // What somebody earns is not with the other things about them.
    const pay = !t.kind && onlyIn(t.field)?.[0].includes("payroll") ? app.catalog.pages.find((p) => p.id === "payroll_employees") : undefined;
    if (pay) {
      const row = await onPage(pay.href, who, app);
      const done = row && (await change(t, row, who));
      if (done) return done;
    }
    let hits = await look(who, t, app);
    if (hits.length === 1) return change(t, { href: hits[0]!.href, row: hits[0]!.row }, hits[0]!.title);
    if (hits.length)
      return {
        line: tell("several"),
        tone: "care",
        choices: hits.slice(0, 6).map((f) => ({ title: f.title, detail: f.detail, heard: heard({ ...t, at: { href: f.href!, row: f.row } }) })),
      };
    if (t.kind) {
      const row = await onPage(t.kind.href, who, app);
      if (row) return change(t, row, who);
    }
    // "Home Depot": what sounded like a kind of record belongs to the name.
    if (t.full && !/^\d+$/.test(who)) return person({ ...t, who: t.full, full: undefined, kind: undefined }, false);
    // "The service plan Yearly roof check": words before the name that say what it is.
    const said = who.split(" ");
    for (const from of [1, 2])
      if (drop && !t.loose && said.length > from) {
        const rest = said.slice(from).join(" ");
        hits = (await look(rest, { ...t, kind: undefined }, app)).filter((f) => matchName(words(rest), words(f.title)) >= 0.97);
        if (hits.length === 1) return change(t, { href: hits[0]!.href, row: hits[0]!.row }, hits[0]!.title);
      }
    if (!t.loose) failed(tell("notFound", { name: who }));
    return null;
  };
  const setting = async (t: Try, { href, label }: Setting): Promise<Outcome | null> => {
    if (location.pathname + location.search !== href) app.go(href);
    // By the name it has there, in either language.
    const own: Try = { ...t, field: words(label) };
    await until(() => location.pathname === href.split("?")[0] && (boxOf(own) ?? boxOf(t)), SLOW);
    return (await fillIn(own, c.more, tell, 200)) ?? (await fillIn(t, c.more, tell, 200));
  };
  const settings = async (t: Try, least: number): Promise<Outcome | null> => {
    const all = await app.settings?.().catch(() => []);
    const hits = settingsFor(t.field, all ?? [], t.place === "company");
    const best = hits[0];
    if (!best || best.score < least) return null;
    const twins = hits.filter((h) => h.score > best.score - 0.03);
    // On the page that is open it is that one.
    const here = twins.find((h) => h.setting.href === location.pathname + location.search) ?? (twins.length === 1 ? best : null);
    if (here) return setting(t, here.setting);
    return {
      line: tell("several"),
      tone: "care",
      choices: twins
        .slice(0, 6)
        .map(({ setting: s }) => ({ title: s.tab || s.group, detail: [s.group, s.label].join(" · "), heard: heard({ ...t, at: { href: s.href, row: s.label } }) })),
    };
  };
  const mine = async (t: Try): Promise<Outcome | null> => {
    for (const href of app.mine ?? []) {
      const done = await change(t, { href }, t.field.join(" "));
      if (done) return done;
    }
    return null;
  };

  const nth = c.tries.find((t) => t.n);
  if (nth) return (await change(nth, nth.at ?? { n: nth.n }, tell("thisOne"))) ?? problem;
  const plain = c.tries.filter((t) => !t.who && !t.place && !t.here && !t.whole);
  const chosen = c.tries.find((t) => t.at && !t.who);
  if (chosen) return setting(chosen, { group: "", tab: "", label: chosen.at!.row ?? chosen.field.join(" "), href: chosen.at!.href });
  for (const t of c.tries) {
    if (found) break;
    const done = t.who && !t.loose ? await person(t) : t.place === "mine" ? await mine(t) : t.place === "company" ? await settings(t, 0.45) : null;
    if (done) return done;
  }
  const record = /\/\d+(\/|$)/.test(location.pathname) || /[?&]open=/.test(location.search) || windowOnTop() !== null;
  const here = [...c.tries.filter((t) => t.here || t.whole), ...plain];
  if (formOpen()) for (const t of here) if (boxOf(t)) return fillIn(t, c.more, tell, 0);
  if (!record)
    for (const t of plain) {
      const done = await settings(t, SURE);
      if (done) return done;
    }
  // On a record "the due date" is a box of that record, and "due" is nobody's name.
  const known = here.filter((t) => isLabel(t.field));
  const theirs = async (list: Try[]) => {
    if (!record || unsaved()) return null;
    for (const t of list) {
      const done = await change(t, {}, (main().querySelector<HTMLElement>("h1")?.innerText ?? "").split("\n")[0]!);
      if (done) return done;
    }
    return null;
  };
  const now = found ? null : await theirs(known);
  if (now) return now;
  if (!known.length && !found && !c.tries.some((t) => t.who && !t.loose))
    for (const t of c.tries.filter((x) => x.who && x.loose)) {
      const done = await person(t);
      if (done) return done;
    }
  const guess = found ? null : await theirs(here.filter((t) => !known.includes(t)));
  if (guess) return guess;
  // The record is locked, or has no such box. Then only a setting with just that name can be meant.
  for (const t of plain) {
    const done = await settings(t, problem ? 0.95 : 0.45);
    if (done) return done;
  }
  // The rules for the form and the list on the screen may still know what to do.
  if (problem || c.or) return c.or ? null : problem;
  return { line: tell("noSetting", { name: (plain[0] ?? c.tries[0]!).field.join(" ") }), tone: "miss" };
}
