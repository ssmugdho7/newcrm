/**
 * Voice commands: how people really ask. "Remind me to call Peter tomorrow", "I spent 60 dollars on
 * gas", "who owes me money", "only the unpaid ones", "sort by date", "print it". Pure code; each reader
 * answers null when the sentence is not its own.
 */
import { kindOf, type Part } from "./fields";
import { pageAt } from "./questions";
import { findName, takeFilters, trimSmall, type Catalog, type Command, type Create, type FilterId, type ListPage, type Page, type Screen } from "./understand";
import { endDate, isSmall, ordinal, plain, readDate, readNumber, say, type Lang, type Word } from "./words";

const list = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const set = (text: string) => new Set(text.split(" "));
const starts = (n: string[], all: string[][]) => all.find((p) => p.length <= n.length && p.every((w, i) => n[i] === w)) ?? null;

export type Everyday = { command: Command; lang: Lang; free?: boolean };

/* ------------------------------------------------------------------ whole sentences about money and time */

const REMIND = {
  en: list("remind me,remind me again,set a reminder,set me a reminder,set up a reminder,set reminder,give me a reminder,put a reminder,dont let me forget"),
  es: list("recuerdame,me recuerdas,recordarme,hazme acordar,ponme un recordatorio,pon un recordatorio,pon recordatorio,programa un recordatorio,no me dejes olvidar,que no se me olvide,acuerdame"),
};
const TO = /^(to|that|about|of|for|de|que|para)$/;
const SPENT = {
  en: list("i spent,we spent,i just spent,we just spent,i paid,we paid,i just paid,i bought,we bought,i just bought,spent"),
  es: list("gaste,gastamos,yo gaste,pague,pagamos,yo pague,compre,compramos,acabo de gastar,acabo de pagar,acabo de comprar,me gaste,nos gastamos"),
};
const OWES =
  /^(?:(?:show|tell|give|let) me |see |list |find out |do you know )*(?:the )?(?:(?:which |what )?(?:customers?|clients?|people|everyone|everybody|anyone|those|ones) )?(?:who|that|which)?(?: still| all)* ?(?:owes?|owe|owing|hasnt paid|havent paid|has not paid|have not paid|didnt pay|did not pay|not paid|need to pay|needs to pay)(?: me| us)?(?: any| the)?(?: money| anything| yet| back)*$/;
const DEBE =
  /^(?:(?:muestrame|dime|ensename|dame|lista) )*(?:(?:el|los|que|cuales|cual) )*(?:(?:clientes?|gente|personas?) )?(?:quien|quienes|que)?(?: todavia| aun)* ?(?:me deben?|nos deben?|deben?|no han? pagado|no me han? pagado|no nos han? pagado|falta por pagar|faltan por pagar)(?: dinero| plata| todavia| aun| nada)*$/;
const TODAY =
  /^(?:(?:show|tell) me )?(?:whats|what is|what do i have|what do we have|what have i got|what i have|what should i do|what needs doing|what are my tasks|what is there|whats there|what am i doing|what do i need)(?: due| todo| to do| doing| left| planned| going on| happening| on| the plan| my plan)*(?: for| on)?(?: today| todays?| my day)$|^everything due today$/;
const HOY =
  /^(?:(?:muestrame|dime|ensename) )?(?:que tengo|que tenemos|que hay|que debo hacer|que tengo que hacer|que tenemos que hacer|que toca|que me toca)(?: que hacer| pendiente| para hacer| por hacer| hacer)*(?: para| el dia de)? hoy$/;
const AHEAD =
  /^(?:(?:show|tell) me )?(?:whats|what is|what do i have|what do we have|what have i got|what i have)(?: on| planned| going on| coming up| scheduled| happening)*(?: for| on)? (?:my schedule|the schedule|tomorrow|this week|next week|this month|the calendar|my agenda|(?:mon|tues|wednes|thurs|fri|satur|sun)day)$|^(?:(?:muestrame|dime) )?(?:que tengo|que tenemos|que hay)(?: que hacer| programado| pendiente)?(?: para| en)? (?:manana|esta semana|la semana que viene|la proxima semana|este mes|mi agenda|la agenda|el lunes|el martes|el miercoles|el jueves|el viernes|el sabado|el domingo)$/;
const WHERE = list(
  "where do i find,where can i find,where can i see,where do i see,where do we see,where can we see,where do i go to see,where do i check,where can i check,where do i get to,how do i get to,how can i get to,how do i go to,how do i open,how can i open,how can i see,where do you keep,where did you put,donde veo,donde encuentro,donde puedo ver,donde puedo encontrar,donde puedo revisar,donde reviso,donde consigo,donde miro,donde quedan,donde queda,como llego a,como abro,como veo,como puedo ver,como puedo abrir",
);

function remind(words: Word[], n: string[], catalog: Catalog): Everyday | null {
  for (const lang of ["en", "es"] as const) {
    const verb = starts(n, REMIND[lang]);
    const task = verb && catalog.creates.find((c) => c.id === "Task");
    if (!task) continue;
    let rest = words.slice(verb.length);
    // "Remind me tomorrow to call Peter": the day may come first.
    const day = readDate(rest.map((w) => w.n));
    if (day && day.used < rest.length && TO.test(rest[day.used]!.n)) rest = [...rest.slice(day.used + 1), ...rest.slice(0, day.used)];
    if (rest[0]?.n === "todo") rest = [{ o: "do", n: "do" }, ...rest.slice(1)];
    if (rest.length > 1 && TO.test(rest[0]!.n) && !readDate(rest.map((w) => w.n))) rest = rest.slice(1);
    const due = endDate(rest);
    let lead = due ? due.rest : rest;
    while (lead.length && /^(for|on|at|para|el)$/.test(lead.at(-1)!.n)) lead = lead.slice(0, -1);
    return { command: { do: "create", what: task, lead, parts: due ? [{ label: ["due", "date"], kind: "due", value: rest.slice(due.rest.length) }] : [] }, lang, free: true };
  }
  return null;
}

const COINS = /^(dollars?|bucks|dolares|dolar|pesos|usd)$/;
/** The first amount in the words, with "dollars" after it: where it starts and ends. */
export function money(words: Word[], from = 0): { at: number; to: number; value: Word[] } | null {
  for (let i = from; i < words.length; i++) {
    const num = readNumber(words.slice(i).map((w) => w.n));
    if (!num || (num.used === 1 && /^(one|un|una|uno)$/.test(words[i]!.n))) continue;
    const to = i + num.used;
    const coins = COINS.test(words[to]?.n ?? "");
    if (coins || /^\$/.test(words[i]!.o) || num.value >= 20) return { at: i, to: coins ? to + 1 : to, value: words.slice(i, to) };
    i = to - 1;
  }
  return null;
}

function spent(words: Word[], n: string[], catalog: Catalog): Everyday | null {
  for (const lang of ["en", "es"] as const) {
    const verb = starts(n, SPENT[lang]);
    const what = verb && catalog.creates.find((c) => c.id === "Expense");
    if (!what) continue;
    const rest = words.slice(verb.length);
    const cost = money(rest);
    if (!cost) return null;
    let lead = [...rest.slice(0, cost.at), ...rest.slice(cost.to)];
    const end = endDate(lead);
    const parts: Part[] = [{ label: ["amount"], kind: "amount", value: cost.value }];
    if (end) {
      parts.push({ label: ["date"], kind: "date", value: lead.slice(end.rest.length) });
      lead = end.rest;
    }
    while (lead.length && (isSmall(lead[0]!.n) || /^(on|for|at|en|por|de)$/.test(lead[0]!.n))) lead = lead.slice(1);
    while (lead.length && isSmall(lead.at(-1)!.n)) lead = lead.slice(0, -1);
    return { command: { do: "create", what, lead, parts }, lang, free: true };
  }
  return null;
}

/* ------------------------------------------------------------------ the list on the screen */

/** Words around "the unpaid ones" that say nothing more. */
const ONLY = set(
  "show me us give see view list open filter filters by to only just the ones one that those which are is it them this with status everything all can i let solo solamente nomas los las la el lo que estan esta son muestra muestrame ensename ver filtra filtrar filtrame por dame de con estado todo todos todas unicamente nada mas invoices",
);
const ONE_OF =
  /^(?:open|show me|show|see|select|choose|pick|click|click on|find|abre|abreme|muestrame|ver|selecciona|elige|escoge|busca) (?:the one|the ones|one|el|la|los|las|el que es|la que es) (?:from|for|of|with|called|named|by|de|del|para|con|llamado|llamada|que se llama) (.+)$/;
const SORT =
  /^(?:sort|order|arrange|sort it|sort them|sort this|sort the list|order them|order it|ordena|ordenar|ordenalos|ordenalas|ordenalo|organiza|ordena la lista) (?:by|by the|por|por el|por la) (.+)$/;
const PAGE = /^(?:(?:go to|show|show me|open|take me to|ve a|ir a|abre|muestra|muestrame|ve a la|abre la) )?(?:the )?(?:page|pagina|la pagina)(?: number| numero)? (\w+)$/;
const NTH_PAGE = /^(?:(?:go to|show|show me|open|ve a|abre|muestrame) )?(?:the |la )?(\w+) (?:page|pagina)$/;
const FILE = set(
  "it this that these them the list table all to into in as an a excel csv spreadsheet file everything data page report pdf document copy lo la esto esta este lista tabla todo a en archivo pagina datos documento el invoice estimate proposal contract factura presupuesto propuesta contrato please",
);
const FILES: Array<[RegExp, RegExp[]]> = [
  [/^(export|exporta|exportar|exportalo|exportala)$/, [/^(export|exportar)\b/, /^(download|descargar)\b/]],
  [/^(print|imprime|imprimir|imprimelo|imprimela)$/, [/^(print|imprimir)\b/, /\bpdf\b/, /^(download|descargar)\b/]],
  [/^(download|descarga|descargar|descargalo|descargala)$/, [/^(download|descargar)\b/, /\bpdf\b/, /^(export|exportar)\b/, /^(print|imprimir)\b/]],
];

export type Here = { page: Page; list?: ListPage; /** One record, not the list of them. */ record: boolean };
export function hereOf(screen: Screen, catalog: Catalog): Here | null {
  const path = screen.here?.() ?? "";
  const page = pageAt(path, catalog);
  return page && { page, list: catalog.lists.find((l) => l.page === page.id), record: path !== page.href.split("?")[0] };
}

function onList(words: Word[], n: string[], here: Here, screen: Screen): Everyday | null {
  const { page, list: l } = here;
  const text = n.join(" ");
  if (l && !here.record) {
    const f = takeFilters(words);
    const id = f.found.find((x) => l.filters?.[x] && x !== "all");
    if (id && f.rest.length && f.rest.every((w) => ONLY.has(w.n))) return { command: { do: "list", page, list: l, filter: id }, lang: langOf(n) };
    const one = l.search ? ONE_OF.exec(text) : null;
    if (one) {
      const q = trimSmall(words.slice(words.length - one[1]!.split(" ").length));
      if (q.length && q.length <= 5) return { command: { do: "list", page, list: l, q: say(q), open: true }, lang: langOf(n), free: true };
    }
    const by = /^(?:filter|filter it|filter them|filter the list|filtra|filtrar) (?:by|for|with|por|con) (.+)$/.exec(text);
    if (by && l.search && !f.found.length) {
      const q = trimSmall(words.slice(words.length - by[1]!.split(" ").length));
      if (q.length && q.length <= 4) return { command: { do: "list", page, list: l, q: say(q) }, lang: langOf(n), free: true };
    }
    const sorted = SORT.exec(text);
    if (sorted) return { command: { do: "sort", by: sorted[1]!.split(" ").filter((w) => !isSmall(w)), said: sorted[1]! }, lang: langOf(n) };
    const paged = PAGE.exec(text) ?? NTH_PAGE.exec(text);
    const nth = paged ? (readNumber([paged[1]!])?.value ?? ordinal(paged[1]!)) : null;
    if (nth && nth > 0 && nth < 1000) return { command: { do: "page", n: nth }, lang: langOf(n) };
  }
  for (const [verb, names] of FILES) {
    if (!verb.test(n[0]!) || !n.slice(1).every((w) => FILE.has(w))) continue;
    const all = screen.buttons();
    for (const name of n.includes("pdf") ? names.filter((x) => !x.source.includes("export")) : names) {
      const hit = all.filter((b) => name.test(b.join(" "))).sort((a, b) => a.length - b.length)[0];
      if (hit) return { command: { do: "press", words: hit, said: say(words), verb: true }, lang: langOf(n) };
    }
    return { command: { do: "press", words: [n[0]!], said: say(words), verb: true }, lang: langOf(n) };
  }
  return null;
}

const SPANISH = set(
  "abre muestrame muestra ensename solo solamente los las el la por filtra filtrar ordena ordenar organiza pagina exporta exportar imprime imprimir descarga descargar donde que quien como dame ver busca selecciona elige escoge estan esta son unicamente de",
);
const langOf = (n: string[]): Lang => (n.some((w) => SPANISH.has(w)) ? "es" : "en");

/* ------------------------------------------------------------------ on the page of a customer */

const PERSON =
  "(?:him|her|them|this|this customer|this client|the customer|the client|this one|this guy|this person|this lead|this prospect|this project|this job|este proyecto|esta obra|este prospecto|el|ella|ellos|este|este cliente|esta clienta|el cliente|la clienta|esta persona|esta|esto)";
export const isPronoun = (words: string[]) => new RegExp(`^(?:para |for |to |a )?${PERSON}$`).test(words.join(" "));
const OWN = [
  new RegExp(
    `^(?:open up|open|show me|show|see|go to|let me see|view|check|list|find|pull up|abre|muestrame|ver|ensename|ve a) (?:all )?(?:his|her|their|its|this customers|the customers|this clients|the clients|sus|su) (.+)$`,
  ),
  new RegExp(
    `^(?:open up|open|show me|show|see|go to|let me see|view|check|list|find|pull up|abre|muestrame|ver|ensename|ve a) (?:all )?(?:the |los |las |el |la )?(.+?) (?:of|for|from|de|del|para) (?:${PERSON}|cliente)$`,
  ),
];

/** All of them, one after the other. `busy`: a form is being filled in, and most words are about it. */
export function everyday(words: Word[], catalog: Catalog, screen: Screen, busy: boolean): Everyday | null {
  if (!words.length) return null;
  const n = words.map((w) => w.n);
  // These open their own window; the CRM asks before one with work in it closes.
  if (/\/\d+/.test(screen.here?.() ?? "") && !busy) {
    const text = n.join(" ");
    const [, en] =
      /^(?:what is|whats|tell me|give me|read me|do you have|do we have) (?:(?:his|her|their|its|the|this|that|customers?|clients?|leads?|vendors?) )*(phone|number|telephone|cell|email)(?: number| address)?(?: (?:of|for) (?:this|that|the) (?:customer|client|lead|vendor|person))?$/.exec(
        text,
      ) ?? [];
    const [, es] =
      /^(?:cual es|dime|dame|tienes|tenemos) (?:(?:el|la|su|un) )?(numero|telefono|celular|correo|email)(?: de telefono| electronico)?(?: (?:de|del) (?:este |esta |el |la )?(?:cliente|prospecto|proveedor|persona))?$/.exec(
        text,
      ) ?? [];
    const what = en ?? es;
    if (what) return { command: { do: "tell", what: /mail|correo/.test(what) ? "email" : "phone" }, lang: en ? "en" : "es", free: false };
  }
  const made = remind(words, n, catalog) ?? spent(words, n, catalog);
  if (made || busy) return made;
  const text = n.join(" ");
  const page = (id: string) => catalog.pages.find((p) => p.id === id);
  const only = (id: string, filter: FilterId): Command | null => {
    const p = page(id);
    const l = catalog.lists.find((x) => x.page === id);
    if (!p) return null;
    return l ? { do: "list", page: p, list: l, filter } : { do: "go", page: p };
  };
  const say2 = (command: Command | null, lang: Lang) => (command ? { command, lang } : null);

  const owed = catalog.lists.find((l) => l.page === "invoices")?.filters?.open ? "open" : "unpaid";
  if (OWES.test(text)) return say2(only("invoices", owed), "en");
  if (DEBE.test(text)) return say2(only("invoices", owed), "es");
  if (TODAY.test(text)) return say2(only("tasks", "today"), "en");
  if (HOY.test(text)) return say2(only("tasks", "today"), "es");
  if (AHEAD.test(text)) return say2(page("calendar") ? { do: "go", page: page("calendar")! } : null, langOf(n));

  const where = starts(n, WHERE);
  if (where) {
    const rest = takeFilters(words.slice(where.length)).rest;
    const hit = findName(
      rest.map((w) => w.n),
      catalog.pages,
    );
    if (hit && hit.score >= 0.95 && !trimSmall([...rest.slice(0, hit.at), ...rest.slice(hit.at + hit.used)]).length) return { command: { do: "go", page: hit.item }, lang: langOf(n) };
  }

  const here = hereOf(screen, catalog);
  if (here) {
    const got = onList(words, n, here, screen);
    if (got) return got;
    // "Open his invoices", on the page of a customer: the part of that page.
    if (here.record) {
      for (const own of OWN) {
        const name = own
          .exec(text)?.[1]
          ?.split(" ")
          .filter((w) => !isSmall(w));
        const tab = name?.length ? screen.buttons().find((b) => b.filter((w) => !/^\d+$/.test(w)).join(" ") === name.join(" ")) : undefined;
        if (tab || (name?.length && findName(name, catalog.pages)?.score === 1)) return { command: { do: "press", words: (tab ?? name)!, said: say(words), verb: true }, lang: langOf(n) };
      }
    }
  }
  // "Show me everything that is overdue": tasks, unless this list knows it.
  const f = takeFilters(words);
  if (f.found.length === 1 && f.rest.length && f.rest.every((w) => ONLY.has(w.n)) && /\b(everything|todo)\b/.test(text))
    return say2(catalog.lists.find((l) => l.page === "tasks")?.filters?.[f.found[0]!] ? only("tasks", f.found[0]!) : null, langOf(n));
  return null;
}

/* ------------------------------------------------------------------ "an invoice for Martinez for 500 dollars, roof repair" */

export const LINES = new Set(["Invoice", "Estimate", "Proposal", "Credit note"]);
const item = (label: string, value: Word[]): Part => ({ label: ["item", "1", label], in: ["item", "1"], kind: kindOf(label), value });
const FOR = /^(for|para|por|of|at|worth|de|about|regarding|sobre)$/;

/** Who it is for, how much, and what it is about, out of everything after "for". */
export function deal(what: Create, value: Word[]): { who: Word[]; parts: Part[] } {
  let who = value;
  let about: Word[] = [];
  const parts: Part[] = [];
  const cost = money(value);
  // "For 500 dollars for Martinez"
  if (cost && cost.at === 0 && FOR.test(value[cost.to]?.n ?? "")) who = value.slice(cost.to + 1);
  else if (cost && cost.at > 0) {
    let end = cost.at;
    while (end > 0 && FOR.test(value[end - 1]!.n)) end--;
    if (!end) return { who, parts };
    who = value.slice(0, end);
    about = value.slice(cost.to);
  }
  // "For Northstar for a new roof"
  const again = who.findIndex((w, i) => i > 0 && i < who.length - 1 && /^(for|para|about|regarding|sobre)$/.test(w.n));
  if (again > 0) {
    about = who.slice(again + 1).concat(about);
    who = who.slice(0, again);
  }
  // "For Morgan title roof repair"
  const title = who.findIndex((w, i) => i > 0 && i < who.length - 1 && /^(title|titled|subject|titulo|titulado|titulada|asunto)$/.test(w.n));
  if (title > 0) {
    about = who.slice(title + 1).concat(about);
    who = who.slice(0, title);
  }
  while (about.length && (isSmall(about[0]!.n) || FOR.test(about[0]!.n))) about = about.slice(1);
  while (about.length && isSmall(about.at(-1)!.n)) about = about.slice(0, -1);
  if (about.length) {
    // An invoice has a title, and what is on its first line.
    parts.push({ label: ["title"], kind: "title", value: about });
    if (LINES.has(what.id) && title < 0 && (what.id !== "Proposal" || cost)) parts.push(item("description", about));
  }
  if (cost) parts.push(LINES.has(what.id) ? item("rate", cost.value) : { label: ["amount"], kind: "amount", value: cost.value });
  return { who, parts };
}

/** "John Smith from Miami": where someone new is from. English only: "de" is part of many names. */
export function from(what: Create, lead: Word[]): { lead: Word[]; parts: Part[] } {
  const at = ["Customer", "Lead"].includes(what.id) ? lead.findIndex((w, i) => i > 0 && w.n === "from" && i < lead.length - 1) : -1;
  return at < 0 ? { lead, parts: [] } : { lead: lead.slice(0, at), parts: [{ label: ["city"], kind: "city", value: lead.slice(at + 1) }] };
}
