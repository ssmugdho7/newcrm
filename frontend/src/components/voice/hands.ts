/**
 * Voice commands, part 8: the hands. They do on the page what a person would do: fill in a box,
 * choose from a list, press a button. So every screen works, also ones made later.
 * Buttons that delete, send, pay or approve are never pressed by voice: they are pointed at.
 */
import { areaOf, COLUMNS, hasKind, kindOf, labelWords, NEAR, ways, type FieldKind, type Part } from "./fields";
import { alsoCalled } from "./labels";
import type { Field, FieldType, Form, Spot } from "./form";
import { asNames, mailNames } from "./names";
import { near } from "./questions";
import { email, isMail, isoDay, isSmall, matchName, phone, plain, readDate, readNumber, readTime, readYear, say, toWords, words, type Word } from "./words";

export type Box = {
  el: HTMLElement;
  label: string;
  /** What the CRM calls it itself: "insurer" under "What is the insurance company?". */ name: string;
  kind?: FieldKind;
  /** The heading above it: "Billing address". */ section: string;
  required: boolean;
};

export const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
/** A page was opened and is not there yet: its placeholder stands there, or how it looked before. */
const turning = () => document.querySelector(".page-progress[data-turning]") !== null;
export async function until<T>(look: () => T | null | undefined | false, ms = 5000): Promise<T | null> {
  const end = performance.now() + ms;
  for (;;) {
    const found = !turning() && look();
    if (found) return found;
    if (performance.now() > end) return null;
    await wait(40);
  }
}

const OURS = "[data-voice]";
export function shown(el: Element): boolean {
  if (!(el instanceof HTMLElement) || el.closest(OURS) || el.closest("[hidden],[inert]")) return false;
  const r = el.getBoundingClientRect();
  // What is folded away keeps its size in newer browsers.
  return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden" && (el.checkVisibility?.() ?? true);
}

export const main = () => document.querySelector<HTMLElement>("main") ?? document.body;
/** Everything is there that a sentence can be about: its tabs, its buttons, its boxes. */
export const pageThere = () => !turning() && ![...main().querySelectorAll("[data-part-waiting]")].some(shown);
/** A sentence about a page that is still on its way waits for it. A part that takes long does not hold it up. */
export async function untilThere() {
  await until(() => true, 8000);
  await until(pageThere, 2000);
}

/** The address changes in the same moment as the page, so then its boxes and rows are there. */
export function arrived(href: string): boolean {
  const to = new URL(href, location.href);
  const now = new URLSearchParams(location.search);
  return location.pathname === to.pathname && [...to.searchParams].every(([key, value]) => now.get(key) === value);
}
/** The window on top, else the page. The help chat and the call bar stand beside the page and are not in the way. */
export function top(): HTMLElement {
  const layers = [...document.querySelectorAll<HTMLElement>('dialog[open],[role="dialog"],[role="alertdialog"],[role="menu"]')].filter((el) => shown(el) && !el.matches("[data-beside]"));
  return layers.at(-1) ?? main();
}
/** Where the boxes are. Lists that open here stay inside the page, so it is the same place. */
export const base = top;
/** The list under a search box for customers and leads (see party-picker.tsx). */
const LISTS = ".party-list";

/** The choices of a box, while they are open. */
export type Choices = { root: HTMLElement; box: HTMLElement | null; search: HTMLInputElement | null; options: () => HTMLElement[] };
export function openChoices(): Choices | null {
  const list = [...document.querySelectorAll<HTMLElement>("[role=listbox]")].findLast((el) => shown(el) && el.closest(LISTS));
  const root = list?.closest<HTMLElement>(LISTS);
  if (!root) return null;
  const box =
    document.querySelector<HTMLElement>(`[role=combobox][aria-controls="${CSS.escape(root.id || "-")}"]`) ??
    [...document.querySelectorAll<HTMLElement>("[role=combobox][aria-expanded=true]")].find((el) => !root.contains(el)) ??
    null;
  return {
    root,
    box,
    // The box itself is what searches the list.
    search: box instanceof HTMLInputElement ? box : null,
    options: () => [...root.querySelectorAll<HTMLElement>("[role=option]")].filter((o) => shown(o) && o.getAttribute("aria-disabled") !== "true"),
  };
}
/** For the rules that read a sentence. */
export const readMenu = () => {
  // The voice itself has it open for a moment, to pick what was said.
  const open = choosing ? null : openChoices();
  return open && { options: open.options().map((o) => words(firstLine(o))), search: open.search !== null };
};
let choosing = 0;
const firstLine = (o: HTMLElement) => (o.innerText || o.textContent || "").split("\n")[0]!.trim();
export async function closeChoices() {
  for (let i = 0; i < 2; i++) {
    const open = openChoices();
    if (!open) return;
    (open.box ?? open.root).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    if (document.activeElement === open.box) open.box?.blur();
    await until(() => !openChoices(), 500);
  }
}

/** People are chosen by ticking their names: together they are one box, "assigned to". */
const PEOPLE = "fieldset.people-picker";
const CONTROL = `input:not([type=hidden]):not([type=file]):not([type=password]):not([type=range]),textarea,select,[role="switch"],[role="checkbox"],[contenteditable="true"],${PEOPLE}`;
/** Ticks and menus in a list of records are about the list, not about a form. */
const IN_LIST = ".list-bar,.contract-table,.menu-list";
/** "Type DELETE to confirm": not a box to fill in by voice (see `agree` in change.ts). */
export const CONFIRM = "dialog.delete-dialog input[name=confirmation]";
/** Forms somebody works in; the search and the filters above a list only change the address. */
export const WORK = 'form:not([role=search]):not([action^="/"])';

const ownText = (node: Element) => {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll("input,select,textarea,small,button,option,[aria-hidden=true],.required,.field-hint,.field-error,.people-count").forEach((x) => x.remove());
  return copy.textContent?.replace(/\s+/g, " ").trim() ?? "";
};
const starred = (label: Element) => /\*/.test(label.textContent ?? "") || label.querySelector(".required") !== null;
export function labelOf(el: HTMLElement): { text: string; star: boolean } {
  if (el instanceof HTMLFieldSetElement) return { text: el.querySelector("legend") ? ownText(el.querySelector("legend")!) : "", star: false };
  const made = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
  const around = made ?? el.closest("label");
  if (around) {
    // "Company" and under it "A business with contact people": the first line is the name.
    const choice =
      (el as HTMLInputElement).type === "radio"
        ? (around as HTMLElement).innerText
            .split("\n")
            .map((l) => l.trim())
            .find(Boolean)
        : "";
    return { text: choice || ownText(around), star: starred(around) };
  }
  const by = el.getAttribute("aria-labelledby");
  const from = by && document.getElementById(by.split(" ")[0]!);
  if (from) return { text: ownText(from), star: starred(from) };
  return { text: el.getAttribute("aria-label") ?? el.getAttribute("placeholder") ?? "", star: false };
}

/** The headings on a form, and for each box the last one above it that is about the same part. */
function headings(root: HTMLElement) {
  // "Item 2" is only there for screen readers.
  const all = [...root.querySelectorAll<HTMLElement>("legend,h2,h3,h4")].filter((x) => shown(x) || (x.matches("legend.visually-hidden") && !x.closest("[hidden]")));
  return (el: HTMLElement) => {
    const over = all.filter((x) => x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && (x.closest("fieldset") ?? x.parentElement?.parentElement)?.contains(el));
    return ownText(over.at(-1) ?? document.createElement("i"));
  };
}

const BY_NAME: Record<string, FieldKind> = {
  name: "name",
  firstname: "first",
  first_name: "first",
  lastname: "last",
  last_name: "last",
  company: "company",
  phone: "phone",
  phonenumber: "phone",
  email: "email",
  contact_id: "customer",
  amount: "amount",
  price: "amount",
  cost: "amount",
  value: "amount",
  date: "date",
  duedate: "due",
  due_on: "due",
  due_date: "due",
  expirydate: "due",
  startdate: "start",
  starts_on: "start",
  starts_at: "start",
  ends_at: "end",
  ends_on: "end",
  address: "address",
  city: "city",
  state: "state",
  zip: "zip",
  description: "description",
  notes: "notes",
  note: "notes",
  title: "title",
  subject: "title",
  customer: "customer",
  customer_id: "customer",
  client_id: "customer",
  vendor_id: "vendor",
  vendor: "vendor",
  category: "category",
  website: "website",
  assignee_ids: "assigned",
  assignee_id: "assigned",
  member_ids: "assigned",
  staff_ids: "assigned",
  spent_on: "date",
  remind_at: "date",
  body: "title",
  issue_date: "date",
  deadline_on: "due",
  summary: "description",
};

/** The filters above a list: a form that only changes the address. */
const filters = (el: HTMLElement) => {
  const form = el.closest("form");
  return form?.method === "get" && (form.getAttribute("action") ?? "").startsWith("/");
};

/** Lists with a small form on every line, like the lead statuses. */
const LINE = ".option-list > li";
/** The line somebody is changing or adding. */
let lineOpen: HTMLElement | null = null;
export const workInLine = (el: HTMLElement | null) => {
  lineOpen = el;
};
export const lineAtWork = () => (lineOpen?.isConnected ? lineOpen : null);
/** The empty line at the end of the list. */
export const newLine = (list: number) => {
  const li = [...base().querySelectorAll<HTMLElement>(".option-list")].filter(shown)[list]?.querySelector<HTMLElement>(":scope > li:last-child");
  return li && !lineName(li) && li.querySelector("form") ? li : null;
};
/** What is on this line now. "" for the one that adds a new one. */
export const lineName = (li: HTMLElement) =>
  li.querySelector("form") && ![...li.querySelectorAll<HTMLElement>("form button")].some((b) => /^(save|saving|guardar|guardando)/.test(plain(b.innerText)))
    ? ""
    : (li.querySelector<HTMLInputElement>("input[name=name]")?.defaultValue || li.querySelector<HTMLElement>("strong")?.innerText || "").trim();

export function boxes(root = base()): Box[] {
  const above = headings(root);
  const only = lineOpen?.isConnected && shown(lineOpen) ? lineOpen : null;
  const period = periodOf(root);
  return [...(only ?? root).querySelectorAll<HTMLElement>(CONTROL)]
    .filter(
      (el) =>
        shown(el) &&
        !el.matches(CONFIRM) &&
        !(el as HTMLInputElement).disabled &&
        !el.closest(`[role=search],nav,thead,${IN_LIST}`) &&
        (el as HTMLInputElement).type !== "search" &&
        (!filters(el) || (period && el.matches(DAY_BOX))) &&
        // What is there already is changed only when it was named.
        (only !== null || !el.closest(LINE) || lineName(el.closest<HTMLElement>(LINE)!) === "") &&
        // The tick in front of a to-do is no box of a form.
        !(el.closest("[data-row]") && !el.closest("form")) &&
        (el.matches(PEOPLE) || !el.closest(PEOPLE)),
    )
    .map((el) => {
      const { text, star } = labelOf(el);
      // "Deadline (optional)"
      const label = text
        .replace(/(.)\s*\([^()]*\)\s*$/u, "$1")
        // "Status of Confirm vendor quote", for those who only hear the page.
        .replace(/^(status|priority|estado|prioridad) (?:of|de) .+$/i, "$1")
        .trim();
      const name = el.getAttribute("name") ?? el.querySelector("input[type=checkbox]")?.getAttribute("name") ?? /^f-([a-z_0-9]+)-/.exec(el.id)?.[1] ?? "";
      // "Item 2 quantity": a line of an invoice.
      const line = /^(\p{L}+ \d+) (.+)$/u.exec(label);
      // "Invoices: Create", in the table with the rights of a role.
      const cell = el.closest("tbody") ? (/^(.+?): ./.exec(el.getAttribute("aria-label") ?? "")?.[1] ?? "") : "";
      return {
        el,
        label,
        name: name.replace(/_(ids?|on|at)$/, "").replace(/_/g, " "),
        kind: name === "billing_address" ? "address" : (kindOf(line?.[2] ?? label) ?? BY_NAME[name] ?? (el.closest(".party-picker") ? "customer" : undefined)),
        section: line?.[1] ?? (cell || above(el)),
        required: star || el.getAttribute("aria-required") === "true" || (el as HTMLInputElement).required === true,
      };
    })
    .filter((b) => b.label || b.kind);
}
const KEEPS = /^(save|guardar)(?! (view|filter|search|layout|column|menu|vista|filtro|busqueda))\b/;
/** A page to fill in without a real form around it: boxes, and a button that saves them. */
const looseForm = (root: HTMLElement): boolean =>
  root === main() &&
  [...root.querySelectorAll<HTMLButtonElement>("button")].some((b) => !b.closest("form,[role=dialog],nav,thead,tbody") && KEEPS.test(plain(b.innerText)) && shown(b)) &&
  [...root.querySelectorAll<HTMLElement>(CONTROL)].filter((el) => !el.closest("[role=search],nav,thead,tbody,form") && (el as HTMLInputElement).type !== "search" && shown(el))
    .length >
    // A table of boxes to tick, like the rights of a role.
    (root.querySelector("tbody [role=checkbox][aria-label*=': '],tbody input[type=checkbox][aria-label*=': ']") ? -1 : 1);
/** The form somebody works in, on the page or in its window. */
export const workOn = (root = base()): HTMLElement | null => root.querySelector<HTMLElement>(WORK) ?? (looseForm(root) ? root : null);
const isForm = (root: HTMLElement) => looseForm(root) || root.querySelector(`${WORK},[role=dialog]`) !== null || root.tagName === "DIALOG" || root.getAttribute("role") === "dialog" || root.tagName === "FORM";
/** Only real forms: a list's page-size menu is no reason to take "phone…" as filling in. */
export const labels = () => {
  const root = base();
  return isForm(root)
    ? boxes(root)
        .map((b) => words(b.label))
        .filter((w) => w.length)
    : [];
};

const names = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
const personAt = (tick: HTMLElement) => (tick.closest("label") ? ownText(tick.closest("label")!) : "");

const typeOf = ({ el, kind }: Box): FieldType => {
  if (el.matches(PEOPLE)) return "choice";
  const role = el.getAttribute("role");
  const type = (el as HTMLInputElement).type;
  if (type === "radio") return "radio";
  if (role === "switch" || role === "checkbox" || type === "checkbox") return "check";
  if (el instanceof HTMLSelectElement || role === "combobox") return "choice";
  if (el.getAttribute("aria-haspopup") === "dialog" || /^(date|datetime-local|time|month)$/.test(type)) return "date";
  if (el.isContentEditable || (el instanceof HTMLTextAreaElement && kind !== "address")) return "long";
  if (type === "number" || el.inputMode === "decimal" || el.inputMode === "numeric") return "number";
  return "text";
};
/** Every kind of box for a day, a month or a time. */
const DAY_BOX = "input[type=date],input[type=datetime-local],input[type=month],input[type=time]";
/** The dates above a list or a report can be said where no form is open, and when the cursor stands in one of them. */
const periodOf = (root: HTMLElement) => !isForm(root) || (chosen?.isConnected === true && chosen.matches(DAY_BOX) && filters(chosen) && root.contains(chosen));
/** The page that the filters around this box lead to: what their "Show" button opens, without loading the CRM again. Null when it is in no such form. */
export function filtered(el: HTMLElement | null = lastBox): string | null {
  const form = el && filters(el) ? el.closest("form") : null;
  if (!form?.querySelector("button:not([type=button])")) return null;
  const asked = [...new FormData(form)].filter((x): x is [string, string] => typeof x[1] === "string" && x[1] !== "");
  return `${form.getAttribute("action")!.split("?")[0]}${asked.length ? `?${new URLSearchParams(asked)}` : ""}`;
}
export const isDate = (b: Box) => typeOf(b) === "date";
/** There is something to save here, and not just the filter of a list or a report. */
export const inForm = () => isForm(base()) && !(lastBox && filters(lastBox));
/** What a box shows now, "" when nothing is filled in. */
export function shows({ el }: Pick<Box, "el">): string {
  if (el.matches(PEOPLE))
    return names(el)
      .filter((x) => x.checked)
      .map(personAt)
      .join(", ");
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) return el.checked ? "✓" : "";
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value.trim();
  if (el instanceof HTMLSelectElement) return el.value && (el.selectedOptions[0]?.text.trim() ?? "");
  if (el.getAttribute("aria-checked")) return el.getAttribute("aria-checked") === "true" ? "✓" : "";
  const text = el.innerText.replace(/\s+/g, " ").trim();
  return el.hasAttribute("data-placeholder") ||
    el.querySelector("[data-placeholder],.text-muted-foreground:not(svg)") ||
    /^(select|choose|pick|none|no |add |selecciona|elige|ningun|sin |—|-$)/i.test(text)
    ? ""
    : text;
}
const spotOf = (b: Box): Spot => ({ label: labelWords(b.label), ...(b.section ? { in: words(b.section) } : {}) });

/** The box a person clicked in or asked for: what is said next goes in there. */
let chosen: HTMLElement | null = null;
/** The box the voice wrote in last. */
let lastBox: HTMLElement | null = null;
let wroteAt = 0;
/** Notes just written may go on after a breath. */
const GOES_ON = 30_000;
/** "10 12", and then "2001". */
const A_BREATH = 10_000;
let clicked = 0;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!(e.target instanceof Element) || e.target.closest(OURS)) return;
      clicked = performance.now();
      const box = e.target.closest<HTMLElement>(CONTROL);
      if (!box) chosen = null;
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab" && e.isTrusted) clicked = performance.now();
    },
    true,
  );
  document.addEventListener(
    "focusin",
    (e) => {
      if (e.target instanceof HTMLElement && e.target.matches(CONTROL) && !e.target.closest(OURS) && performance.now() - clicked < 400) chosen = e.target;
    },
    true,
  );
}

/** The open form, for the rules that read a sentence about it. */
export function readScreen(): Form {
  const root = base();
  const form = !periodOf(root);
  // A report or a list has no form, but its period can be said. Of two boxes called "to", only the one they are at.
  const days = form || !root.querySelector(DAY_BOX) ? [] : boxes(root).filter((b) => isDate(b) && !b.el.closest("tbody"));
  const all = form ? boxes(root) : days.filter((b) => b.el === chosen || b.el === lastBox || days.filter((x) => x.label === b.label && x.section === b.section).length === 1);
  if (!form && !all.length) return { fields: [], busy: false };
  const at = (el: HTMLElement | null) => {
    const b = el?.isConnected ? all.find((x) => x.el === el) : undefined;
    return b ? spotOf(b) : null;
  };
  const soft = () => {
    const b = performance.now() - wroteAt < GOES_ON ? all.find((x) => x.el === lastBox) : undefined;
    return b && typeOf(b) === "long" ? { ...spotOf(b), soft: true } : null;
  };
  // A customer who was chosen already stands there as a name with a cross. It can be changed too.
  const party = all.some((b) => b.kind === "customer") ? null : root.querySelector(".party-chosen button");
  const given: Field[] = party ? [{ label: ["customer"], kind: "customer", type: "choice", empty: false }] : [];
  const fields = all.map((b): Field => ({
    ...spotOf(b),
    section: b.section ? words(b.section) : undefined,
    kind: b.kind,
    type: typeOf(b),
    empty: !shows(b),
    required: b.required,
    ...(b.el === chosen || b.el === lastBox ? { text: allOf(b) } : {}),
    ...(b.el instanceof HTMLSelectElement
      ? { options: [...b.el.options].filter((o) => o.value).map((o) => words(o.text)) }
      : b.el.matches(PEOPLE)
        ? { options: names(b.el).map((x) => words(personAt(x))) }
        : {}),
    ...((b.el as HTMLInputElement).type === "month" ? { month: true } : {}),
  }));
  const picked = at(chosen);
  const fresh = performance.now() - wroteAt < A_BREATH;
  if (!form) return { fields: [], days: fields, last: at(lastBox), chosen: picked, fresh, busy: false };
  return {
    fields: given.concat(fields),
    last: at(lastBox),
    chosen: picked ?? soft(),
    fresh,
    busy: root !== main() || /\/(new|edit|create)\b|[?&](new|edit|create)=/.test(location.pathname + location.search) || at(lastBox) !== null,
  };
}
/** All that is written in a box, line by line. */
const allOf = ({ el }: Box) =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.isContentEditable ? el.innerText : "";
/** Boxes people write in. Null for lists, days and check boxes. */
export const writtenIn = (box: Box): string | null => (["text", "long", "number"].includes(typeOf(box)) ? allOf(box) : null);
/** The same box with another text. */
export function rewrite({ el }: Box, value: string) {
  touch(el);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return write(el, value);
  el.focus();
  document.execCommand("selectAll");
  document.execCommand(value ? "insertText" : "delete", false, value);
}
export const lastSpot = () => (lastBox?.isConnected ? labelWords(boxes().find((b) => b.el === lastBox)?.label ?? "") : []);
export const wroteIn = (box: Box | null) => {
  if (box) {
    follow(box.el);
    worked(box.el);
  }
  lastBox = box?.el ?? null;
  wroteAt = performance.now();
  // Notes are often said in pieces: they stay the place to write in.
  if (chosen && !(box?.el === chosen && typeOf(box) === "long")) chosen = null;
};

/** A long form moves along with what is said: the filled box is on the screen, and not under the voice bar. */
function follow(el: HTMLElement) {
  const { top, bottom } = el.getBoundingClientRect();
  if (top > 90 && bottom < window.innerHeight - 150) return;
  el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/** Go to a box; the next words go in there. */
export function goTo(box: Box) {
  chosen = box.el;
  touch(box.el);
  box.el.scrollIntoView({ block: "center", behavior: "smooth" });
  (box.el.matches(PEOPLE) ? names(box.el)[0] : box.el)?.focus({ preventScroll: true });
}
export function neighbour(by: 1 | -1): Box | null {
  const all = boxes().filter((b) => typeOf(b) !== "radio");
  const from = all.findIndex((b) => b.el === (chosen ?? lastBox ?? document.activeElement));
  return from < 0 ? (all[0] ?? null) : (all[from + by] ?? null);
}
/** Boxes that must be filled in and are not yet: of the form they are at, when the page has more of them. */
export const missing = () => {
  const form = [lastBox, chosen].find((el) => el?.isConnected && shown(el))?.closest("form");
  return boxes()
    .filter((b) => b.required && !shows(b) && !(b.el instanceof HTMLInputElement && b.el.type === "radio" && document.querySelector(`input[type=radio][name="${CSS.escape(b.el.name)}"]:checked`)) && (!form || (b.el.closest("form") ?? form) === form))
    .map((b) => nameOfBox(b));
};
export const nameOfBox = (b: Box) => {
  const own = b.label
    .replace(/\(.*?\)|\*/g, "")
    .replace(/\s+/g, " ")
    .replace(/[?:\s]+$/, "")
    .trim();
  return areaOf(words(b.section)).length && !own.startsWith(b.section) ? `${b.section} · ${own}` : own;
};

/** Which box a spoken part means. */
export function findBox(part: Part, all: Box[], least = 0.55): Box | null {
  // "Company ABC Roofing" is not the choice between person and company.
  const list = all.filter((b) => (b.el as HTMLInputElement).type !== "radio");
  const said = part.label.join(" ");
  const named = list.filter((b) => words(b.label).join(" ") === said || labelWords(b.label).join(" ") === said);
  const exact = (part.in && named.find((b) => words(b.section).join(" ") === part.in!.join(" "))) || named.find((b) => b.el === chosen) || named[0];
  // "Item 2 price": only the boxes under that heading.
  const near = part.in ? list.filter((b) => words(b.section).join(" ") === part.in!.join(" ")) : [];
  if (near.length && !(exact && near.includes(exact))) {
    const own = findBox({ ...part, in: undefined, label: part.label.length > part.in!.length ? part.label.slice(part.in!.length) : part.label }, near);
    if (own) return own;
  }
  if (exact) return exact;
  if (part.kind)
    for (const kind of NEAR[part.kind] ?? [part.kind]) {
      const hit = list.find((b) => b.kind === kind);
      if (hit) return hit;
    }
  if (part.kind)
    for (const kind of NEAR[part.kind] ?? [part.kind]) {
      // "Note type" is a list to choose from: nothing is written there.
      const hit = list.find((b) => hasKind(b.label, kind) && !(kind === "notes" && typeOf(b) === "choice"));
      if (hit) return hit;
    }
  // "Payment method" where the box is called "Payment mode".
  const other = ways(part.label).map((w) => w.join(" "));
  const twin = list.filter((b) => other.includes(labelWords(b.label).join(" ")));
  if (twin.length === 1) return twin[0]!;
  // "Fecha de vencimiento", "salary": the same in the other language, or another word for it.
  const called = list.find((b) => alsoCalled(part.label, b.label)) ?? list.find((b) => b.name && alsoCalled(part.label, b.name, true));
  if (called) return called;
  let best: Box | null = null;
  let score = least;
  for (const b of list) {
    const s = matchName(part.label, words(b.label));
    if (s > score) [best, score] = [b, s];
  }
  return best;
}

/* ------------------------------------------------------------------ writing */

let touch: (el: HTMLElement) => void = () => {};
/** The light goes to whatever is filled in or pressed, so that people see what happens. */
export const onTouch = (then: typeof touch) => {
  touch = then;
};

export function write(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  // React keeps its own copy of the value: set it the way typing does.
  Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

const best = (spoken: string[], list: HTMLElement[]) => {
  let hit: HTMLElement | null = null;
  let score = 0.5;
  for (const el of list)
    for (const way of ways(spoken)) {
      const s = matchName(way, words(el.innerText || el.textContent || ""));
      if (s > score) [hit, score] = [el, s];
    }
  return hit;
};

/** Who is signed in: "assign it to me". */
/** Who is signed in, as the sidebar says it. */
export const whoAmI = () => document.querySelector(".sidebar-user strong")?.textContent ?? "";
/** Tick the people who were named: "Ana and Peter". */
function tickPeople(el: HTMLElement, value: Word[]): string | null {
  const all = names(el);
  const find = (said: Word[]) => {
    const n = said.map((w) => w.n).filter((w) => !["to", "a", "with", "con"].includes(w));
    const fits = all.map((x) => ({ x, s: matchName(n, words(personAt(x))) })).sort((a, b) => b.s - a.s)[0];
    return fits && fits.s > 0.5 ? fits.x : null;
  };
  const one = find(value);
  const pieces = value.reduce<Word[][]>((out, w) => (["and", "y", "e"].includes(w.n) ? [...out, []] : [...out.slice(0, -1), [...out.at(-1)!, w]]), [[]]);
  const hits = one && pieces.length < 2 ? [one] : pieces.filter((p) => p.length).map(find);
  const found = hits.filter((x) => x !== null);
  for (const x of found) if (!x.checked) x.click();
  return found.length ? found.map(personAt).join(", ") : null;
}

/** "Example dot com slash roofs" → example.com/roofs */
const address = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+(dot|punto)\s+/g, ".")
    .replace(/\s+(slash|barra|diagonal)\s+/g, "/")
    .replace(/\s+(dash|hyphen|guion)\s+/g, "-")
    .replace(/\s+/g, "");
/** "Smtp.example.com" and "M/d/Y" are wrong: an address or a code stays as it is. */
const cap = (text: string) => (/^\S*[./_:@]\S+$/.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1));
const NAMES = new Set<FieldKind | undefined>(["name", "first", "last", "city", "company", "customer", "vendor"]);

const ZONES: Record<string, string> = {
  eastern: "America/New_York",
  central: "America/Chicago",
  mountain: "America/Denver",
  pacific: "America/Los_Angeles",
  florida: "America/New_York",
  miami: "America/New_York",
  texas: "America/Chicago",
  california: "America/Los_Angeles",
  arizona: "America/Phoenix",
  hawaii: "Pacific/Honolulu",
  alaska: "America/Anchorage",
  bangladesh: "Asia/Dhaka",
  este: "America/New_York",
  centro: "America/Chicago",
  pacifico: "America/Los_Angeles",
};
/** "New York", "eastern time" → America/New_York */
function zoneIn(el: HTMLInputElement | HTMLTextAreaElement, text: string): string | null {
  const said = plain(text.replace(/[_/]/g, " "))
    .replace(/ ?\b(standard|daylight|time|zone|hora|del|de la)\b ?/g, " ")
    .trim();
  const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  const zone = ZONES[said] ?? all.find((z) => plain(z.replace(/[_/]/g, " ")) === said || plain(z.split("/").at(-1)!.replace(/_/g, " ")) === said);
  if (!zone) return null;
  write(el, zone);
  return zone;
}

/** The day, month or time that was said, the way a box of that type keeps it. What was not said stays: "2001" after "10 12", "3 pm" after the day. */
function dayFor(n: string[], type: string, old: string): string | null {
  const said = readDate(n, undefined, true);
  const time = said?.time ?? readTime(n)?.time;
  if (type === "time") return time ?? null;
  const year = said ? null : readYear(n);
  const was = /^\d{4}(-\d{2}(?:-\d{2})?)/.exec(old);
  // February 29 is not in every year.
  const day = said ? (said.month === "alone" && type !== "month" ? null : said.day) : year && was ? `${year}${was[1]!.replace(/-02-29$/, year % 4 ? "-02-28" : "-02-29")}` : null;
  if (type === "month") return day && day.slice(0, 7);
  if (type === "date") return day;
  if (!day && !time) return null;
  return `${day ?? (old.slice(0, 10) || isoDay(new Date()))}T${time ?? (old.slice(11, 16) || "09:00")}`;
}

/** Put the spoken value in the box, in the form the box wants. Returns what was written. */
export async function fill(box: Box, spoken: Word[], exact?: string, more = false): Promise<string | null> {
  const { el } = box;
  touch(el);
  const person = !exact && el instanceof HTMLInputElement;
  const value =
    person && ["first", "last"].includes(box.kind ?? "")
      ? asNames(spoken)
      : person && (box.kind === "email" || el.type === "email")
        ? mailNames(
            spoken,
            boxes()
              .filter((b) => ["first", "last", "name", "company"].includes(b.kind ?? "") && b.el !== el)
              .flatMap((b) => toWords(shows(b))),
          )
        : spoken;
  const self = value.length < 4 && /^(me|myself|to me|mi|a mi|a mi mismo|yo|yo mismo|yo misma)$/.test(value.map((w) => w.n).join(" "));
  const n = self ? words(whoAmI()) : value.map((w) => w.n);
  const text = exact ?? say(value);
  if (el.matches(PEOPLE)) return tickPeople(el, self ? toWords(whoAmI()) : value);
  if (el instanceof HTMLSelectElement) {
    const option = best(n, [...el.options].filter((o) => o.value !== "") as HTMLElement[]) as HTMLOptionElement | null;
    if (!option) return null;
    write(el, option.value);
    return option.text.trim();
  }
  const role = el.getAttribute("role");
  if (role === "switch" || role === "checkbox" || (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio"))) {
    const on = !["no", "not", "off", "false", "none", "unchecked", "apagado", "desactivado"].includes(n[0] ?? "");
    setCheck(el, on);
    return on ? "✓" : "✗";
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (role === "combobox" && !(el instanceof HTMLTextAreaElement)) return choose(el, n, text);
    const type = el.type;
    let out = cap(text);
    // The settings keep a zone as "America/New_York". A place that is none is not written.
    if (/^(time ?zone|zona horaria)$/.test(plain(box.label))) return exact ? (write(el, exact), exact) : zoneIn(el, text);
    if (type === "email" || (box.kind === "email" && !/\b(name|signature|description|subject|template|nombre|firma|descripcion|asunto)\b/.test(plain(box.label))))
      out = email(text);
    // "User name or email", "Link": an address in a box for any text.
    else if (type === "text" && box.kind !== "phone" && /\b(e-?mail|correo)\b/.test(plain(box.label)) && isMail(text)) out = email(text);
    else if (type === "text" && /\b(link|url|enlace|web address|web site|website|sitio web|direccion web|pagina web)$/.test(plain(box.label)) && / (dot|punto) /.test(text)) out = address(text);
    else if (type === "tel" || box.kind === "phone") out = phone(n) || text;
    else if (type === "url" || box.kind === "website") out = address(text).replace(/^(?!https?:)/, "https://");
    else if (/^(date|datetime-local|month|time)$/.test(type)) {
      // "4:30" is a time where one is asked for, and else April 30.
      const clock = !/^(date|month)$/.test(type) && value.length === 1 && /^\d{1,2}:\d{2}$/.test(value[0]!.o);
      const day = dayFor(clock ? ["at", ...n] : n, type, el.value);
      if (!day) return null;
      write(el, day);
      // The browser's own calendar would stay open over the page.
      if (document.activeElement === el) el.blur();
      return day;
    } else if (type === "number" || el.inputMode === "decimal" || el.inputMode === "numeric" || box.kind === "amount") {
      const num = readNumber(n[0] && isSmall(n[0]) ? n.slice(1) : n);
      if (!num) return null;
      out = String(num.value);
    } else if (box.kind === "zip") out = n.join("").toUpperCase();
    else if (box.kind === "state" && /^\p{L}{2}$/u.test(text)) out = text.toUpperCase();
    else if (
      (NAMES.has(box.kind) || /\b(customer|client|contact|person|company) name$|^nombre (?:de la |del |de )?(cliente|contacto|persona|empresa)$/.test(plain(box.label))) &&
      (box.kind !== "name" || boxes().some((b) => ["phone", "email", "first"].includes(b.kind ?? ""))) &&
      !(el instanceof HTMLTextAreaElement) &&
      !hasKind(box.label, "title") &&
      !/\b(task|tarea)\b/i.test(box.label) &&
      !exact
    )
      out = value.map((w) => (/^[a-záéíóúñü]/.test(w.o) && !isSmall(w.n) ? cap(w.o) : w.o)).join(" ");
    if (el.maxLength > 0) out = out.slice(0, el.maxLength);
    // After "new line" it goes on there.
    if (more && el.value.trim()) out = /\n\s*$/.test(el.value) ? el.value + out : `${el.value.trimEnd()}${/[.!?,:;]$/.test(el.value.trimEnd()) ? "" : "."} ${out}`;
    // Tags: a comma makes one.
    if (box.kind === "tags") out = out.replace(/ (and|y) /g, ",");
    write(el, box.kind === "tags" ? `${out},` : out);
    return out;
  }
  if (role === "combobox") return chooseAll(el, value);
  if (el.isContentEditable) {
    el.focus();
    const old = el.innerText.trim();
    const range = document.createRange();
    range.selectNodeContents(el);
    if (more) range.collapse(false);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    document.execCommand("insertText", false, more && old ? `${/[.!?,:;]$/.test(old) ? "" : "."} ${cap(text)}` : cap(text));
    return text;
  }
  return null;
}

/** Take out what a box holds. False for boxes that always hold something. */
export async function emptyBox(box: Box): Promise<boolean> {
  const { el } = box;
  const type = typeOf(box);
  if (el.matches(PEOPLE)) for (const x of names(el)) setCheck(x, false);
  else if (type === "check") setCheck(el, false);
  else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    // Tags stand next to their box, each with its own cross.
    if (box.kind === "tags") el.parentElement?.querySelectorAll<HTMLElement>("button").forEach((b) => b.click());
    write(el, "");
  } else if (el.isContentEditable) {
    el.focus();
    document.execCommand("selectAll");
    document.execCommand("delete");
  } else if (el instanceof HTMLSelectElement) {
    const none = [...el.options].find((o) => !o.value);
    if (none) write(el, "");
  } else el.parentElement?.querySelector<HTMLElement>(":scope > button:not([role])")?.click();
  await wait(60);
  return !shows(box);
}

/** What is in a box now, to put it back on "undo". Null for boxes that cannot be read. */
export function keep({ el }: Box): (() => void) | null {
  if (el.matches(PEOPLE)) {
    const was = names(el).map((x) => x.checked);
    return () => el.isConnected && names(el).forEach((x, i) => setCheck(x, was[i] ?? false));
  }
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
    const was = el.checked;
    return () => el.isConnected && el.type === "checkbox" && setCheck(el, was);
  }
  // A chosen customer takes the place of the search box: undoing it presses the cross.
  if (el.getAttribute("role") === "combobox" && el.closest(".party-picker")) {
    const picker = el.closest(".party-picker")!;
    return () => picker.querySelector<HTMLElement>(".party-chosen button")?.click();
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    const was = el.value;
    return () => el.isConnected && el.value !== was && write(el, was);
  }
  const role = el.getAttribute("role");
  if (role === "switch" || role === "checkbox") {
    const was = el.getAttribute("aria-checked") === "true";
    return () => el.isConnected && setCheck(el, was);
  }
  return null;
}

/** "VIP and wholesale", in a list that takes more than one. */
async function chooseAll(el: HTMLElement, value: Word[]): Promise<string | null> {
  const one = await choose(
    el,
    value.map((w) => w.n),
    say(value),
  );
  const cuts = value.map((w, i) => (["and", "y", "e"].includes(w.n) ? i : -1)).filter((i) => i > 0);
  if (one || !cuts.length) return one;
  const done: string[] = [];
  for (const [k, from] of [-1, ...cuts].entries()) {
    const piece = value.slice(from + 1, cuts[k] ?? value.length);
    const hit = piece.length
      ? await choose(
          el,
          piece.map((w) => w.n),
          say(piece),
        )
      : null;
    if (hit) done.push(hit);
  }
  return done.length ? done.join(", ") : null;
}

const NOBODY = /no matching|nobody found|could not be loaded|no se encontr|ning[uú]n|no hay|no se pudo/i;
/** Open the choices of a box and leave them open, for the person to look at. Null when it has none to show. */
export async function openBox(box: Box): Promise<Choices | null> {
  const { el } = box;
  const now = openChoices();
  if (now?.box === el) return now;
  await closeChoices();
  goTo(box);
  if (el.getAttribute("role") !== "combobox") return null;
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
  const open = await until(openChoices, 1500);
  // Customers come from the server a moment later.
  if (open) await until(() => open.options().length > 0 || NOBODY.test(open.root.innerText), 5000);
  return open;
}
/** Boxes with choices: the one that is meant, else the one people are at, else the first empty one. */
export function choiceBox(label?: string[], section?: string[]): Box | null {
  const all = boxes().filter((b) => typeOf(b) === "choice");
  if (label) return findBox({ label, kind: kindOf(label.join(" ")), value: [], in: section }, all);
  const at = all.find((b) => b.el === chosen) ?? all.find((b) => b.el === lastBox || b.el === document.activeElement);
  return at ?? all.find((b) => b.required && !shows(b)) ?? all.find((b) => !shows(b)) ?? all[0] ?? null;
}

/** Press one of the open choices. `many`: more than one fits, and they are shown. */
export async function pickChoice(open: Choices, say: { n?: number; words: string[]; said: string }): Promise<{ name: string; box: Box | null } | { many: number } | null> {
  const fits = () => {
    const all = open
      .options()
      .map((o) => ({ o, s: Math.max(0, ...near(say.words).map((w) => matchName(w, words(firstLine(o))))) }))
      .filter((x) => x.s > 0.5);
    const top = Math.max(0, ...all.map((x) => x.s));
    return all.filter((x) => x.s > top - 0.02).map((x) => x.o);
  };
  let hit: HTMLElement | undefined;
  if (say.n) hit = open.options().at(say.n > 0 ? say.n - 1 : -1);
  else {
    let all = fits();
    if (open.search && all.length !== 1) {
      // The page shows some of them; the search knows them all.
      write(open.search, say.said);
      const from = performance.now();
      await wait(120);
      await until(() => (fits().length > 0 && performance.now() - from > 450) || NOBODY.test(open.root.innerText), 6000);
      all = fits();
    }
    if (all.length > 1) return { many: all.length };
    hit = all[0];
    if (!hit && open.search) write(open.search, "");
  }
  if (!hit) return null;
  const name = firstLine(hit);
  const box = boxes().find((b) => b.el === open.box) ?? null;
  if (hit.dataset.on === undefined) pressOption(hit);
  // Lists that take more than one stay open.
  await until(() => !openChoices(), 350);
  if (box) wroteIn(box);
  return { name, box };
}

/** Lists that open: open it, type the name when it searches, press the best match, and close it. */
async function choose(el: HTMLElement, n: string[], text: string): Promise<string | null> {
  choosing++;
  try {
    const layer = top();
    const hit = await chooseOne(el, n, text);
    // Lists that take more than one stay open.
    if (!(await until(() => top() === layer, 260))) {
      (top().contains(document.activeElement) ? document.activeElement! : top()).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      await until(() => top() === layer, 700);
    }
    return hit;
  } finally {
    choosing--;
  }
}
/** Type the name in the search box, wait for the server's list and press the name. */
async function chooseOne(el: HTMLElement, n: string[], text: string): Promise<string | null> {
  if (!(el instanceof HTMLInputElement)) return null;
  el.focus();
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
  write(el, text);
  const from = performance.now();
  const list = () => openChoices()?.options() ?? [];
  const old = list().map(firstLine).join("|");
  const sure = (o: HTMLElement) => matchName(n, words(firstLine(o))) >= 0.97;
  const hit = await until(() => {
    const found = best(n, list());
    // The names that were already there stay until the new ones arrive.
    if (found && (sure(found) || list().map(firstLine).join("|") !== old || performance.now() - from > 2500)) return found;
    return performance.now() - from > 600 && NOBODY.test(openChoices()?.root.innerText ?? "") ? "none" : null;
  }, 8000);
  if (!hit || hit === "none") {
    write(el, "");
    return null;
  }
  const name = firstLine(hit);
  pressOption(hit);
  return name;
}

function pressOption(el: HTMLElement) {
  el.scrollIntoView({ block: "nearest" });
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  el.click();
}

export function setCheck(el: HTMLElement, on: boolean) {
  const now = el instanceof HTMLInputElement ? el.checked : el.getAttribute("aria-checked") === "true";
  if (now !== on) el.click();
}

/* ------------------------------------------------------------------ pressing */

/** `title`: what people call it, when there is more on it than that: the name on a person's card, the first line of a row. */
export type Press = { el: HTMLElement; text: string; title?: string };
const HEADING = "strong,b,h1,h2,h3,h4,h5,.font-medium,.font-semibold";
function titleOf(el: HTMLElement, text: string): string | undefined {
  if (!el.childElementCount || el.hasAttribute("aria-label")) return undefined;
  const head = [...el.querySelectorAll<HTMLElement>(HEADING)].find((x) => shown(x) && !x.closest("[aria-hidden=true],[role=img]"));
  const copy = head?.cloneNode(true) as HTMLElement | undefined;
  copy?.querySelectorAll("em,small,svg,[aria-hidden=true],[role=img]").forEach((x) => x.remove());
  const hidden = [...el.querySelectorAll<HTMLElement>("[aria-hidden=true],[role=img]")].map((x) => (x.innerText ?? "").trim());
  const title = (
    copy?.textContent ||
    el.innerText.split("\n").find((line) => /\p{L}{2}/u.test(line) && !hidden.includes(line.trim())) ||
    ""
  )
    .replace(/\s+/g, " ")
    .trim();
  return title.length > 1 && title.length < 90 && title !== text ? title : undefined;
}
/** Where buttons can be meant: a window with a form covers the page, and a name said there is no link behind it. */
export const reach = (): ParentNode => (base() !== main() && isForm(base()) && boxes().length ? base() : document);
export function buttons(root: ParentNode = base()): Press[] {
  return [...root.querySelectorAll<HTMLElement>('button,a[href],summary,[role="tab"],[role="menuitem"],[role="menuitemcheckbox"],[role="option"],[role="button"],[role="radio"]')]
    .filter((el) => shown(el) && !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true")
    .map((el): Press => {
      const text = (el.getAttribute("aria-label") || el.innerText || el.title || "").replace(/\s+/g, " ").trim();
      const title = titleOf(el, text);
      return { el, text: text.length < 90 ? text : (title ?? ""), ...(title ? { title } : {}) };
    })
    .filter((b) => b.text);
}
/** The tabs, views and quick filters of the page, not those in its forms. */
export const tabs = (): Press[] =>
  buttons().filter(
    ({ el }) =>
      !el.closest("form,label,tbody,ul[data-list]") &&
      (el.matches("[role=tab]") ||
        (el.matches("[role=radio]") && el instanceof HTMLButtonElement) ||
        (el.matches("a[href]") && el.closest("nav,[role=tablist]") !== null && !el.closest("[aria-label=breadcrumb],[data-slot=breadcrumb]"))),
  );
/** What a row is called: the first of its cells with words in it. */
export function rowName(row: HTMLElement): string {
  for (const cell of row.querySelectorAll<HTMLElement>("td,th")) {
    const text = (cell.innerText ?? "").replace(/\s+/g, " ").trim();
    if (/\p{L}{2}/u.test(text)) return titleOf(cell, "") ?? text.slice(0, 80);
  }
  return "";
}
/** Everything to press, and also the rows that open wherever they are pressed. Those with a link of that name are there already. */
export function pressable(root: ParentNode = base()): Press[] {
  const all = buttons(root);
  const known = new Set(all.map((b) => plain(nameOf(b))));
  const open = [...root.querySelectorAll<HTMLElement>("tbody tr")]
    .filter((el) => shown(el) && getComputedStyle(el).cursor === "pointer")
    .map((el): Press => ({ el, text: rowName(el) }))
    .filter((b) => b.text && !known.has(plain(b.text)));
  return [...all, ...open];
}
/** A button's name without its count: "Notes 0" → "Notes". */
export const nameOf = (press: Press) => (press.title ?? press.text).replace(/\s+\d+$/, "");

export const findButton = (spoken: string[], need = 0.62): Press | null => findButtons(spoken, need)[0] ?? null;
/** The buttons that fit best. More than one when their names fit equally well: "Maria" for two people of that name. */
export function findButtons(spoken: string[], need = 0.62): Press[] {
  const tries = ways(spoken);
  const look = (root: ParentNode, min: number): Press[] | null => {
    let hits: Press[] = [];
    let score = min;
    for (const b of pressable(root)) {
      const name = words(b.text);
      // Counts and shortcuts on a button ("Overdue 3") are not part of its name.
      const names = [name, name.filter((w) => !/^\d+$/.test(w)), ...(b.title ? [words(b.title)] : [])];
      const s = Math.max(...tries.flatMap((t) => names.map((x) => matchName(t, x))));
      if (s > score + 0.001) [hits, score] = [[b], s];
      else if (hits.length && s > score - 0.001 && !hits.some((x) => plain(nameOf(x)) === plain(nameOf(b)))) hits.push(b);
    }
    return hits.length ? hits : null;
  };
  const open = openChoices();
  const option = open && look(open.root, need);
  if (option) return option;
  const layer = base();
  if (reach() === layer) return look(layer, need) ?? [];
  return look(layer, need) ?? (layer === main() || !layer.matches("main") ? look(main(), need) : null) ?? (layer === main() ? look(document.body, Math.max(need, 0.8)) : null) ?? [];
}

const GUARDED =
  /\b(delete|remove|erase|send|resend|pay|refund|void|approve|publish|sign|sign out|log out|logout|reject|decline|archive|merge|convert|charge|transfer|run payroll|finalize|deactivate|reset password|eliminar|borrar|quitar|enviar|reenviar|mandar|pagar|reembolsar|anular|aprobar|publicar|firmar|cerrar sesion|salir|rechazar|archivar|fusionar|convertir|cobrar|transferir|finalizar|desactivar)\b/;
/** Deleting, sending, paying, approving… and what a form would do with one of those buttons. A plain link only opens a page. */
export function guarded(press: Press): boolean {
  // A card or a row that folds out only shows more, whatever is written on it.
  if (press.el.tagName === "SUMMARY") return false;
  if (press.el instanceof HTMLAnchorElement && !press.el.hasAttribute("download")) return false;
  // "New pay run" and "New sign-off" only open a form.
  if (
    /^(new|add|create|edit|save|update|nuev[oa]|agregar|crear|editar|guardar) (a |an |the |un |una |el |la )?(pay runs?|sign-? ?offs?|pago|pagos)\b(?!.* (and|y) )/.test(
      plain(press.text),
    )
  )
    return false;
  if (/^(stop|detener|parar)\b/.test(plain(press.text))) return false;
  if (/^(tab|option|radio)$/.test(press.el.getAttribute("role") ?? "")) return false;
  return GUARDED.test(plain(press.text)) || press.el.matches(".danger,.danger-text");
}

export function pressIt(el: HTMLElement) {
  if (el.getAttribute("role") === "option") return pressOption(el);
  el.scrollIntoView({ block: "nearest" });
  touch(el);
  // What folds out below the edge of the window comes into view, its name on top.
  const card = el.tagName === "SUMMARY" ? el.closest("details") : null;
  if (card && !card.open) {
    unfolded = card;
    window.setTimeout(() => {
      const { top: from, bottom, height } = card.getBoundingClientRect();
      if (!card.open || (bottom < window.innerHeight && from > 80)) return;
      card.style.scrollMarginTop = "90px";
      card.scrollIntoView({ block: height > window.innerHeight - 120 ? "start" : "nearest", behavior: "smooth" });
    }, 80);
  }
  el.click();
}

/** A form that can be saved, also when its button waits for a first change. */
export const formOpen = () =>
  hasBoxes() &&
  [...base().querySelectorAll<HTMLButtonElement>("button")].some(
    (b) =>
      shown(b) &&
      /^(save|create|update|add|record|submit|publish|open|log|book|schedule|send|invite|guardar|crear|actualizar|agregar|anadir|registrar|publicar|abrir|reservar|programar|enviar|invitar)\b/.test(
        plain(b.innerText),
      ) &&
      (b.type === "submit" || b.closest("form") || looseForm(base())),
  );
/** One box is enough in a window ("Edit group"), but a place for a note is no form. */
const hasBoxes = () => {
  const many = labels().length;
  return many > 1 || (many === 1 && windowOnTop() !== null && typeOf(boxes()[0]!) !== "long");
};

/** Show where it is, for buttons a person has to press. */
export function pointAt(el: HTMLElement) {
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.focus({ preventScroll: true });
  el.setAttribute("data-voice-point", "");
  window.setTimeout(() => el.removeAttribute("data-voice-point"), 5000);
}

/** The button that saves the form on top. Null when it would also send, pay or publish. */
export function saveButton(): { el: HTMLElement; safe: boolean } | null {
  const root = base();
  const all = buttons(root).filter((b) => b.el instanceof HTMLButtonElement);
  const isSave = (b: Press) => /^(save|rename|create|add|update|submit|book|log|record|done|guardar|renombrar|crear|agregar|anadir|actualizar|registrar|reservar|listo|post|continue|continuar)\b/.test(plain(b.text));
  const submits = all.filter((b) => (b.el as HTMLButtonElement).type === "submit" && b.el.closest("form") && !b.el.closest("[role=search],header,aside"));
  // The form being filled in first, and "Save" before "Save and add contact".
  const form = lastBox?.isConnected ? lastBox.closest("form") : null;
  const near = submits.filter((b) => b.el.closest("form") === form);
  const pick = (list: Press[]) => list.find((b) => /^(save|guardar)$/.test(plain(b.text)) && !guarded(b)) ?? list.find((b) => isSave(b) && !guarded(b));
  // Never the button of another form than the one they work in.
  if (near.length && !pick(near)) return { el: near[0]!.el, safe: !guarded(near[0]!) };
  const ready = pick(near) ?? pick(submits) ?? all.find((b) => /^(save|guardar)\b/.test(plain(b.text)) && !guarded(b)) ?? null;
  if (ready) return { el: ready.el, safe: true };
  const other = submits.find((b) => b.el.closest("form")!.querySelectorAll("input,textarea,select").length > 1) ?? null;
  return other ? { el: other.el, safe: !guarded(other) } : null;
}

/** How many records the list on the page has, all pages together. Null while it loads, or when it does not say. */
export function total(): number | null {
  const list = [...main().querySelectorAll<HTMLElement>("[data-rows]")].find(shown);
  if (list) return list.getAttribute("aria-busy") === "true" ? null : Number(list.dataset.rows);
  // A list without a second page shows all it has.
  return [...main().querySelectorAll(".table-footer")].some(shown) ? null : lines().length || null;
}
/** The amounts above a list: "Outstanding $6,420.00". The chosen one alone, else the first three. */
export function sums(): string {
  const all = [...main().querySelectorAll<HTMLElement>(".contract-counters > *")]
    .filter(shown)
    .map((el) => ({
      on: el.getAttribute("aria-current") !== null,
      amount: el.querySelector("strong,dd")?.textContent?.trim() ?? "",
      name: (el.querySelector(":scope > span,dt") as HTMLElement | null)?.innerText.trim() ?? "",
    }))
    .filter((x) => /[$€£]\s?\d/.test(x.amount));
  const on = all.filter((x) => x.on);
  return (on.length ? on : all.slice(0, 3)).map((x) => `${x.name} ${x.amount}`.trim()).join(", ");
}

type Head = { el: HTMLElement; name: string; w: string[] };
/** The heads that sort the list. On a phone they are hidden, and still work. */
const heads = (): Head[] =>
  [...main().querySelectorAll<HTMLElement>("thead th button:not([role=checkbox])")]
    .filter((el) => shown(el.closest("table")!))
    .map((el) => ({ el, name: el.innerText.trim(), w: words(el.innerText) }))
    .filter((h) => h.w.length);
/** The head of the column that was meant. */
function column(by: string[], all: Head[]): Head | null {
  const best = (list: string[]) =>
    all
      .map((h) => ({ h, s: Math.max(...ways(list).map((x) => matchName(x, h.w))) }))
      .filter((x) => x.s >= 0.6)
      .sort((a, b) => b.s - a.s)[0]?.h;
  const group = COLUMNS.filter((g) => g.includes(by.join(" ")) || by.some((w) => g.includes(w)));
  const hit =
    best(by) ??
    group
      .flat()
      .map((w) => all.find((h) => h.w.join(" ") === w))
      .find(Boolean) ??
    group
      .flat()
      .map((w) => best(w.split(" ")))
      .find(Boolean);
  return hit ?? null;
}
export type Way = "up" | "down";
/** What is in a column: days gone by, days to come, amounts, names, or something with an order of its own. */
export type Holds = "past" | "next" | "sum" | "name" | "other";
const DAY =
  /\b\d{4}-\d\d-\d\d\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|ene|abr|ago|dic)[a-z]* \d{1,2}\b|\b\d{1,2} (?:de )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|ene|abr|ago|dic)|\b(?:today|yesterday|tomorrow|hoy|ayer|manana|ago|hace)\b/;
const SUM = /^[-(]?\s?[$€£]?\s?\d[\d.,]*\s?(?:%|h|hrs?|hours?|horas?)?\)?$/;
function holds({ el, w }: Head): Holds {
  const th = el.closest("th")!;
  const name = w.join(" ");
  const at = [...th.parentElement!.children].indexOf(th);
  const cells = [...th.closest("table")!.querySelectorAll<HTMLTableRowElement>("tbody tr")]
    .slice(0, 12)
    .map((r) => (r.cells[at]?.innerText ?? "").trim())
    .filter((t) => /[\p{L}\d]/u.test(t));
  const most = (is: (t: string) => boolean) => cells.length > 0 && cells.filter(is).length * 2 > cells.length;
  if (/^(?:number|numero|no|id|status|estado|estatus|stage|etapa|priority|prioridad)$/.test(name)) return "other";
  if (/\b(?:date|day|created|added|updated|fecha|dia|creado|agregado)\b/.test(name) || most((t) => DAY.test(plain(t))))
    return /\b(?:due|deadline|starts?|ends?|expir\w*|next|venc\w*|inicio|fin|limite|proxim\w*)\b/.test(name) ? "next" : "past";
  if (most((t) => SUM.test(t))) return "sum";
  return COLUMNS[1]!.some((x) => w.includes(x)) ? "name" : "other";
}
const sortedNow = ({ el }: Head): Way | undefined => ({ ascending: "up" as const, descending: "down" as const })[el.closest("th")!.getAttribute("aria-sort") ?? ""];
/** The list is still on its way. */
const loading = () => [...main().querySelectorAll("[data-rows][aria-busy=true]")].some(shown);
/** Sort the list the way people mean it: the newest, the highest, the soonest or the letter A first, unless they say otherwise. */
export async function sortBy(by: string[], way?: Way | "flip"): Promise<{ name: string; way?: Way; holds: Holds } | "empty" | null> {
  const find = (): Head | null => {
    const all = heads();
    return by.length ? column(by, all) : (all.find((h) => sortedNow(h)) ?? column(["date"], all) ?? all[0] ?? null);
  };
  await until(() => !loading() && (heads().length > 0 || main().querySelector('[data-rows="0"]') !== null), 5000);
  const first = find();
  if (!first) return heads().length || !main().querySelector('[data-rows="0"]') ? null : "empty";
  const what = holds(first);
  const usual: Way = what === "past" || what === "sum" ? "down" : "up";
  const old = sortedNow(first);
  const want = way === "flip" ? ((old ?? usual) === "up" ? "down" : "up") : (way ?? usual);
  // Pressed once it goes one way, again the other way, and some lists have a third step.
  for (let i = 0; i < 3; i++) {
    const head = find();
    const now = head && sortedNow(head);
    if (!head || now === want) break;
    head.el.click();
    if (!(await until(() => find() && sortedNow(find()!) !== now, 8000))) break;
  }
  await until(() => !loading(), 5000);
  const end = find();
  return { name: first.name.length > 3 ? first.name.toLowerCase() : first.name, way: end ? sortedNow(end) : undefined, holds: what };
}

export type Row = {
  el: HTMLElement;
  link: HTMLElement | null;
  menu: HTMLElement | null;
  text: string;
  /** What the record is called. */
  name: string;
};
const MENU = ":is(.menu > button[aria-controls],.media-more)";
const OWN = /^(edit|rename|delete|remove|revoke|editar|renombrar|eliminar|borrar|quitar|revocar)\b/;
/** Records that are no rows of a table: cards and plain lists, each with its own button to change or delete it. */
function cards(): Row[] {
  const found = new Set<HTMLElement>([...base().querySelectorAll<HTMLElement>(LINE)].filter((li) => shown(li) && lineName(li)));
  for (const { el, text } of buttons()) {
    const card = OWN.test(plain(text)) || /^(more )?actions for |^(mas )?acciones (de|para|del) /.test(plain(text)) ? el.closest<HTMLElement>("li,article") : null;
    if (card && !el.closest("form:not([data-row-form])") && !card.querySelector("input:not([type=checkbox]),textarea,h1")) found.add(card);
  }
  // People and things that fold out, such as the cards of the team.
  const folds = [...base().querySelectorAll<HTMLElement>("details:has(> summary :is(strong,h2,h3,h4))")].filter(
    (el) => shown(el) && !el.closest("form") && el.parentElement!.querySelectorAll(":scope > details").length > 1,
  );
  if (!found.size) folds.forEach((el) => found.add(el));
  return [...found].map((el) => {
    const fold = el.tagName === "DETAILS" ? el.querySelector<HTMLElement>("summary") : null;
    if (fold) return { el, link: fold, menu: null, text: fold.innerText.replace(/\s+/g, " ").trim(), name: titleOf(fold, "") ?? fold.innerText.split("\n")[0]! };
    const line = el.matches(LINE) ? lineName(el) : "";
    if (line) return { el, link: null, menu: null, text: line, name: line };
    const link = buttons(el).find((b) => !OWN.test(plain(b.text)) && !b.el.matches(MENU) && (b.el.innerText ?? "").trim().length > 1)?.el ?? null;
    const menu = [...el.querySelectorAll<HTMLElement>(MENU)].findLast(shown) ?? null;
    const name = el.querySelector<HTMLElement>("h2,h3,h4,strong")?.innerText || el.innerText;
    return {
      el,
      link: link && plain(name).includes(plain(link.innerText)) ? link : null,
      menu,
      text: el.innerText.replace(/\s+/g, " ").trim(),
      name: name.trim().split("\n")[0]!.slice(0, 80),
    };
  });
}
/** Rows of the list on the page, first to last. */
export function lines(): Row[] {
  const found = [...base().querySelectorAll<HTMLElement>("tbody tr, [data-row], ul[data-list] > li")].filter(shown);
  if (!found.length) return cards();
  return found.map((el) => {
    const link =
      [...el.querySelectorAll<HTMLElement>("a[href], button:not([aria-haspopup],[aria-expanded],[role])")].find(
        (x) => shown(x) && !x.closest(".row-links") && !x.matches(".danger-text") && !OWN.test(plain(x.innerText ?? "")) && (x.innerText ?? "").trim().length > 1 && !/^(mailto|tel|https?):/.test(x.getAttribute("href") ?? ""),
      ) ?? null;
    const menu = [...el.querySelectorAll<HTMLElement>(MENU)].findLast(shown) ?? null;
    return { el, link, menu, text: el.innerText.replace(/\s+/g, " ").trim(), name: (link ?? el.querySelector<HTMLElement>("strong,h3,p"))?.innerText.replace(/\s+/g, " ").trim() ?? "" };
  });
}
const opens = (row: Row) => getComputedStyle(row.el).cursor === "pointer";
/** Rows with something to open or press. */
export const rows = (): Row[] => lines().filter((r) => r.link || r.menu || buttons(r.el).length > 0 || opens(r));
/** What tells two records with the same name apart: the next thing in the row. */
export function besides(row: Row): string | undefined {
  const cells = row.el instanceof HTMLTableRowElement ? [...row.el.cells] : [];
  const own = cells.findIndex((cell) => cell.contains(row.link));
  return cells
    .slice(own + 1)
    .map((cell) => cell.innerText.replace(/\s+/g, " ").trim())
    .find((text) => /[\p{L}\d]{2}/u.test(text));
}
/** Open the record of a row, the way the list itself does it. */
export async function openLine(row: Row): Promise<boolean> {
  const el = row.link ?? (await inRowMenu(row, (t) => /^(open|view|abrir|ver)\b/.test(t)))?.el ?? (opens(row) ? row.el : null);
  if (!el) return false;
  pressIt(el);
  return true;
}
export const inRow = (el: Element) => el.closest(`tbody, [data-row], ul[data-list], ${LINE}`) !== null;

/** "Edit" or "Delete" in a row: next to its name, or in its menu. */
export async function inRowMenu(row: Row, is: (text: string) => boolean): Promise<Press | null> {
  return buttons(row.el).find((b) => is(plain(b.text))) ?? (row.menu ? inMenu(row.menu, is) : null);
}
/** Open a menu and find one of its lines. Closes it again when it is not there. */
export async function inMenu(menu: HTMLElement, is: (text: string) => boolean): Promise<Press | null> {
  // The menu of a folder or file stands at the end of the page.
  const far = () => [...document.querySelectorAll<HTMLElement>(".media-menu")].find(shown);
  const open = () => (menu.matches(".media-more") ? far() !== undefined : menu.getAttribute("aria-expanded") === "true");
  if (!open()) menu.click();
  const list = await until(() => (menu.matches(".media-more") ? far() : [...(menu.parentElement?.querySelectorAll<HTMLElement>(".menu-list") ?? [])].find(shown)), 1500);
  const hit = list && buttons(list).find((b) => is(plain(b.text)));
  if (hit) return hit;
  if (open()) menu.click();
  await until(() => !open(), 600);
  return null;
}
/** The menus of the record itself ("More"), not of the rows or the head of a list. */
export const menus = () =>
  [...base().querySelectorAll<HTMLElement>(MENU)].filter(
    (el) =>
      shown(el) &&
      !inRow(el) &&
      !el.closest(".list-bar,.media-tile") &&
      /^(more|actions?|more actions|options|new|create|mas|acciones|mas acciones|opciones|nuevo|crear|)( .*)?$/.test(plain(el.getAttribute("aria-label") || el.innerText)),
  );
const openMenu = () => [...document.querySelectorAll<HTMLElement>(`${MENU}[aria-expanded=true]`)].findLast(shown) ?? null;

/** Is a form still being saved? Its button waits as long. */
const SAVES = "button:not([type=button])";
const pending = (form: Element) => [...form.querySelectorAll<HTMLButtonElement>(SAVES)].some((b) => shown(b) && b.disabled);
const WRONG = ":user-invalid:not(form,fieldset),[aria-invalid=true],.field-error,.notice.error";
/** Wait for the answer after "save": saved, or the first thing that is wrong. "late" when it takes too long. */
export async function settled(form: Element | null, from: string): Promise<{ is: "saved" | "late" } | { is: "wrong"; box: HTMLElement | null; why: string }> {
  const began = performance.now();
  // The browser itself stops a form with an empty box that must be filled in.
  const empty = form instanceof HTMLFormElement ? [...form.elements].find((x) => x instanceof HTMLElement && "validity" in x && !(x as HTMLInputElement).validity.valid) : undefined;
  if (empty) return { is: "wrong", box: empty as HTMLElement, why: "" };
  let busy = false;
  // A save can be over sooner than anybody looks: the button itself tells that it waited.
  const watch = new MutationObserver((changes) => { busy ||= changes.some(({ target }) => (target as Element).matches(SAVES)); });
  if (form) watch.observe(form, { attributes: true, attributeFilter: ["disabled"], subtree: true });
  // A note that was added: its box is empty again, and the button waits for the next one.
  const texts = form ? [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea,input:not([type])")].filter((x) => x.value.trim() && shown(x)) : [];
  const end = await until(() => {
    if (!form || !form.isConnected || location.href !== from) return "saved";
    if (texts.length && texts.every((x) => !x.value) && ![...form.querySelectorAll(WRONG)].some(shown)) return "saved";
    if (pending(form)) {
      busy = true;
      return null;
    }
    // Before the first answer an old message can still stand there.
    if (!busy && performance.now() - began < 700) return null;
    if ([...form.querySelectorAll(WRONG)].some(shown)) return "wrong";
    if (busy || !shown(form) || form.querySelector(".notice.success")) return "saved";
    return performance.now() - began > 3500 ? "late" : null;
  }, 12_000);
  watch.disconnect();
  if (end === "wrong") {
    const note = [...form!.querySelectorAll<HTMLElement>(WRONG)].filter(shown);
    const why = note.find((x) => x.matches(".field-error")) ?? note.find((x) => x.matches(".notice"));
    return {
      is: "wrong",
      box: note.find((x) => x.matches("input,select,textarea")) ?? why?.closest(".field")?.querySelector<HTMLElement>("input,select,textarea") ?? null,
      why: why?.innerText.replace(/\s+/g, " ").trim() ?? "",
    };
  }
  return { is: end ?? "late" };
}

const moves = (el: HTMLElement) => el.scrollHeight > el.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(el).overflowY);
/** What scrolls: the window on top or the page, and where that stands still the largest list on it. Null: the browser's window. */
function scroller(way: 1 | -1): HTMLElement | null {
  const inside = (el: HTMLElement | null): HTMLElement | null => (!el || el === document.body ? null : moves(el) ? el : inside(el.parentElement));
  const layer = top();
  const page = layer.tagName === "MAIN" || layer === document.body;
  const box = inside(layer);
  const goes = (el: Element) => (way > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 2);
  if (box ? goes(box) : page && goes(document.scrollingElement ?? document.documentElement)) return box;
  const parts = [...layer.querySelectorAll<HTMLElement>("*")].filter((el) => !el.closest(OURS) && shown(el) && el.clientHeight > 120 && moves(el) && goes(el));
  return parts.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0] ?? box;
}
/** Where the last one began, and which way it went. */
let scrolled: { box: HTMLElement | null; from: number; way: 1 | -1 } | null = null;
/** `by`: how far, in heights of the window. `instead`: of the last one, for a sentence that went on. False when it is at its end already. */
export function scroll(to: "down" | "up" | "top" | "bottom" | "on", by = 0.75, instead = false): boolean {
  const way = to === "on" ? (scrolled?.way ?? 1) : to === "up" || to === "top" ? -1 : 1;
  const last = instead && scrolled && (scrolled.box?.isConnected ?? true) ? scrolled : null;
  const box = last ? last.box : scroller(way);
  const now = box?.scrollTop ?? window.scrollY;
  // "Stop scrolling"
  if (!by) return ((box ?? window).scrollTo({ top: now, behavior: "instant" }), true);
  const from = last?.from ?? now;
  const height = box?.clientHeight ?? window.innerHeight;
  const end = (box?.scrollHeight ?? document.documentElement.scrollHeight) - height;
  const y = Math.max(0, Math.min(end, to === "top" ? 0 : to === "bottom" ? end : from + way * height * by));
  scrolled = { box, from, way };
  if (Math.abs(y - now) < 2) return instead;
  (box ?? window).scrollTo({ top: y, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return true;
}

/** The open window or dialog, if there is one. */
export const windowOnTop = () => {
  const layer = base();
  return layer.matches("dialog,[role=dialog],[role=alertdialog]") ? layer : null;
};

/** Windows and forms someone wrote in, by hand or by voice: not left without asking. */
const written = new Set<Element>();
if (typeof document !== "undefined") {
  // A page without a real form: the box itself.
  const holder = (el: Element) =>
    el.closest("dialog,[role=dialog]") ?? el.closest(`main ${WORK}`) ?? (!filters(el as HTMLElement) && el.closest("main") && looseForm(main()) ? el : null);
  const note = (el: Element) => {
    const at = holder(el);
    if (at && !el.matches(CONFIRM) && el.matches("input:not([type=search]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]")) written.add(at);
  };
  // Written before the microphone was turned on.
  document
    .querySelectorAll<HTMLInputElement>("dialog input[type=text],dialog input:not([type]),dialog textarea,[role=dialog] input[type=text],[role=dialog] input:not([type]),[role=dialog] textarea")
    .forEach((el) => el.value && note(el));
  document.addEventListener("input", (e) => e.target instanceof Element && note(e.target), true);
  document.addEventListener(
    "submit",
    (e) => {
      const form = e.target as HTMLFormElement;
      const at = holder(form) ?? form;
      void settled(form, location.href).then((end) => end.is === "saved" && written.delete(at));
    },
    true,
  );
}
/** What was chosen from a list is work as well, in a form that waits for its save button. */
function worked(el: HTMLElement) {
  const form = el.closest(WORK);
  const waits = form && [...form.querySelectorAll<HTMLButtonElement>("button")].some((b) => shown(b) && b.type === "submit");
  if (waits) written.add(form.closest("dialog,[role=dialog]") ?? form);
}
/** Is there something on the screen that would be lost by leaving? */
export function unsaved(): boolean {
  for (const el of written) if (!el.isConnected) written.delete(el);
  const layer = windowOnTop();
  return layer ? written.has(layer) : [...written].some((el) => shown(el) && !el.matches("dialog,[role=dialog]"));
}
/** The card that was unfolded last by voice. */
let unfolded: HTMLElement | null = null;
/** "Add an item" unfolds a form on the list itself, without a button to leave it: fold it up again, empty. "Close Maria": her card. */
export function foldAway(name?: string[]): boolean {
  const open = [...document.querySelectorAll<HTMLDetailsElement>("main details[open]")].filter((d) => shown(d) && d.querySelector(WORK));
  const called = (d: HTMLElement) => buttons(d).some((b) => b.el.tagName === "SUMMARY" && matchName(name!, words(nameOf(b))) >= 0.62);
  const fold = name ? open.find(called) : open.find((d) => [...written].some((el) => d.contains(el))) ?? open.find((d) => d === unfolded) ?? (open.length === 1 ? open[0]! : null);
  if (!fold) return false;
  fold.querySelectorAll("form").forEach((form) => {
    form.reset();
    written.delete(form);
  });
  fold.open = false;
  return true;
}
/** A page without a real form was saved. */
export const kept = () => written.forEach((el) => !el.matches("dialog,[role=dialog],form") && written.delete(el));
/** They said to leave it. A form that is still there a moment later was not left: it counts again. */
export function forgetWork() {
  const [old, at] = [[...written], location.href];
  written.clear();
  window.setTimeout(() => location.href === at && old.forEach((el) => el.isConnected && shown(el) && written.add(el)), 2500);
}

/** The help chat, which stands beside the page. */
export const chatBeside = () => [...document.querySelectorAll<HTMLElement>("[data-beside]")].find(shown) ?? null;

/** Close what is on top. */
export function closeTop(): boolean {
  if (openChoices()) {
    void closeChoices();
    return true;
  }
  const menu = openMenu();
  if (menu) {
    menu.click();
    return true;
  }
  const layer = top();
  if (layer === main()) {
    const chat = chatBeside();
    const cross = chat && buttons(chat).find((b) => /^(close|cerrar)\b/.test(plain(b.text)));
    cross?.el.click();
    return Boolean(cross);
  }
  shut(layer);
  return true;
}

/** Close one window: its close button, else Escape. */
export function shut(layer: HTMLElement) {
  if (layer instanceof HTMLDialogElement) return layer.close();
  const cross = buttons(layer).find((b) => /^(close|cerrar|cancel|cancelar|dismiss)\b/.test(plain(b.text)));
  if (cross) cross.el.click();
  else (layer.contains(document.activeElement) ? document.activeElement! : layer).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
}

/** The search box above the list on this page. */
export const searchBox = (): HTMLInputElement | null =>
  windowOnTop()
    ? null
    : ([...main().querySelectorAll<HTMLInputElement>("input[type=search],[role=search] input")].find((el) => shown(el) && !el.closest("form:not([role=search]),nav")) ?? null);
