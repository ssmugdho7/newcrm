/**
 * Voice commands: how people really ask. "Remind me to call Peter tomorrow", "I spent 60 dollars on
 * gas", "who owes me money", "only the unpaid ones", "sort by date", "print it". Pure code; each reader
 * answers null when the sentence is not its own.
 */
import { askedIn } from "./answers";
import { COLUMNS, kindOf, type Part } from "./fields";
import { pageAt } from "./questions";
import { readReach } from "./reach";
import { findName, takeFilters, trimSmall, type Catalog, type Command, type Create, type FilterId, type ListPage, type Page, type Screen } from "./understand";
import { endDate, isSmall, ordinal, plain, readDate, readNumber, say, type Lang, type Word } from "./words";

const list = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const set = (text: string) => new Set(text.split(" "));
const starts = (n: string[], all: string[][]) => all.find((p) => p.length <= n.length && p.every((w, i) => n[i] === w)) ?? null;

export type Everyday = { command: Command; lang: Lang; free?: boolean; /** What comes after it, on the page it opens. */ then?: Command[] };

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

const PAY = "(?:check|cheque|payment|deposit|cash|money|pago|deposito|abono|efectivo|dinero|plata|transferencia|wire|transfer|zelle|card)";
/** "I got a check for 500 from Parker", "Parker paid me 500 dollars": money that came in, by who said it and from whom. */
const GOT: Array<[Lang, RegExp]> = [
  ["en", /^(?:i|we)(?: have| just|ve)* (?:got|received|collected|took in|get)(?: paid)?\b(.*)$/],
  ["en", /^(?:i|we)(?: have| just|ve)* (?:was|were|been) paid\b(.*)$/],
  ["en", /^(.+?) (?:has |have |just |already |finally )*(?:paid|gave|sent|brought|handed)(?: (?:me|us))\b(.*)$/],
  ["en", /^(.+?) (?:has |have |just |already |finally )*(paid \$?\d.*)$/],
  ["es", /^(?:ya )?(?:yo )?(?:recibi|recibimos|cobre|cobramos|me dieron|nos dieron|me llego|nos llego|me pagaron|nos pagaron|me entro|nos entro)\b(.*)$/],
  ["es", /^(.+?) (?:ya )?(?:me|nos) (?:pago|dio|entrego|mando|trajo|deposito|transfirio)\b(.*)$/],
  ["es", /^(?:me|nos) (?:pago|dio|entrego|mando|trajo|deposito|transfirio)\b(.*)$/],
];
const FROM = /^(?:from|by|de|del|por parte de)$/;
const HOW: Array<[RegExp, string]> = [
  [/^(?:check|cheque)$/, "check"],
  [/^(?:cash|efectivo)$/, "cash"],
  [/^(?:card|tarjeta)$/, "card"],
  [/^(?:wire|transfer|transferencia|transfirio)$/, "bank transfer"],
  [/^zelle$/, "zelle"],
];
/** The payment goes on the invoice it is for: that customer's, else one of those that are not paid. */
function cameIn(words: Word[], n: string[], catalog: Catalog): Everyday | null {
  const text = n.join(" ");
  const hit = GOT.map(([lang, all]) => ({ lang, is: all.exec(text) })).find((x) => x.is);
  const page = catalog.pages.find((p) => p.id === "invoices");
  const l = catalog.lists.find((x) => x.page === "invoices");
  const cost = hit && page && l?.search ? money(words) : null;
  if (!hit?.is || !page || !l?.search || !cost) return null;
  // "I got 20 leads", "Peter gave me 30 flyers": only money counts.
  const sure = COINS.test(words[cost.to - 1]?.n ?? "") || /^\$/.test(words[cost.at]!.o) || n.some((w) => new RegExp(`^${PAY}$`).test(w)) || /\bpaid\b|\bpag(?:o|aron)\b|\bcobr/.test(text);
  if (!sure) return null;
  const rest = [...words.slice(0, cost.at), ...words.slice(cost.to)];
  const day = endDate(rest);
  const said = day ? day.rest : rest;
  // Who: in front of the verb, or after "from".
  const front = hit.is.length > 2 ? words.slice(0, hit.is[1]!.split(" ").length) : [];
  const at = said.findIndex((w, i) => FROM.test(w.n) && i < said.length - 1 && !/^(?:cash|check|money|dollars|efectivo|cheque|dinero|dolares|the|la|el)$/.test(said[i + 1]!.n));
  const name = trimSmall(front.length ? front : at >= 0 ? said.slice(at + 1) : []).filter((w) => !COINS.test(w.n));
  if (name.length > 4 || name.some((w) => new RegExp(`^${PAY}$`).test(w.n) || /^\d/.test(w.n)) || /^(?:they|he|she|somebody|someone|who|it|el|ella|ellos|alguien|quien)$/.test(name[0]?.n ?? ""))
    return null;
  const how = HOW.find(([is]) => n.some((w) => is.test(w)))?.[1];
  const parts: Part[] = [
    { label: ["amount"], kind: "amount", value: cost.value },
    ...(how ? [{ label: ["payment", "method"], value: how.split(" ").map((w) => ({ o: w, n: w })) }] : []),
    ...(day ? [{ label: ["date"], kind: "date" as const, value: rest.slice(day.rest.length) }] : []),
  ];
  const open: FilterId = l.filters?.open ? "open" : "unpaid";
  if (!name.length) return { command: { do: "list", page, list: l, filter: open }, lang: hit.lang, free: true };
  return {
    command: { do: "list", page, list: l, q: say(name), filter: open, open: true },
    lang: hit.lang,
    free: true,
    then: [{ do: "add", words: ["payment", "a payment", "pago", "un pago"], said: hit.lang === "es" ? "pago" : "payment", lead: [], parts, there: true }],
  };
}

/* ------------------------------------------------------------------ the list on the screen */

/** Words around "the unpaid ones" that say nothing more. */
const ONLY = set(
  "show me us give see view list open filter filters by to only just the ones one that those which are is it them this with status everything all can i let solo solamente nomas los las la el lo que estan esta son muestra muestrame ensename ver filtra filtrar filtrame por dame de con estado todo todos todas unicamente nada mas",
);
const ONE_OF =
  /^(?:open|show me|show|see|select|choose|pick|click|click on|find|abre|abreme|muestrame|ver|selecciona|elige|escoge|busca) (?:the one|the ones|one|el|la|los|las|el que es|la que es) (?:from|for|of|with|called|named|by|de|del|para|con|llamado|llamada|que se llama) (.+)$/;
const PAGE = /^(?:(?:go to|show|show me|open|take me to|ve a|ir a|abre|muestra|muestrame|ve a la|abre la) )?(?:the )?(?:page|pagina|la pagina)(?: number| numero)? (\w+)$/;
const NTH_PAGE = /^(?:(?:go to|show|show me|open|ve a|abre|muestrame) )?(?:the |la )?(\w+) (?:page|pagina)$/;
const FILE = set(
  "it this that these them the list table all to into in as an a excel csv spreadsheet file everything data page report pdf document copy lo la esto esta este lista tabla todo a en archivo pagina datos documento el invoice estimate proposal contract factura presupuesto propuesta contrato please",
);
export type FileJob = "export" | "print" | "download";
const FILES: Record<FileJob, { verb: RegExp; names: RegExp[] }> = {
  export: { verb: /^(export|exporta|exportar|exportalo|exportala)$/, names: [/^(export|exportar)\b/, /^(download|descargar)\b/] },
  print: { verb: /^(print|imprime|imprimir|imprimelo|imprimela)$/, names: [/^(print|imprimir)\b/, /\bpdf\b/, /^(download|descargar)\b/] },
  download: { verb: /^(download|descarga|descargar|descargalo|descargala)$/, names: [/^(download|descargar)\b/, /\bpdf\b/, /^(export|exportar)\b/, /^(print|imprimir)\b/] },
};
/** What the button for it is called, the best name first. */
export const fileNames = (job: FileJob, said: string): RegExp[] =>
  /\bpdf\b/i.test(said) ? [...(job === "print" ? [] : [/\bpdf\b/]), ...FILES[job].names.filter((x) => !x.source.includes("export"))] : FILES[job].names;

/* ------------------------------------------------------------------ in which order */

type Order = { by: string[]; way?: "up" | "down" | "flip"; said: string };
type End = [RegExp, "up" | "down", string];
/** Which end comes first, and what that says about the column. */
const ENDS: End[] = [
  [/^(?:newest|latest|recent|recientes?|ultim[oa]s)$/, "down", "date"],
  [/^(?:oldest|earliest)$/, "up", "date"],
  [/^(?:highest|biggest|largest|greatest)$/, "down", "amount"],
  [/^(?:lowest|smallest|cheapest)$/, "up", "amount"],
  [/^soonest$/, "up", "due"],
  [/^(?:alphabetical|alphabetically|alfabetic[oa]|alfabeticamente)$/, "up", "name"],
  [/^(?:ascending|ascendente)$/, "up", ""],
  [/^(?:descending|descendente)$/, "down", ""],
];
/** These need "most", "first" or the other end: "big to small". */
const HALF_ENDS: End[] = [
  [/^(?:new|newer|nuev[oa]s?)$/, "down", "date"],
  [/^(?:old|older|antigu[oa]s?|viej[oa]s?)$/, "up", "date"],
  [/^(?:high|higher|big|bigger|large|expensive|mayor(?:es)?|alt[oa]s?|grandes?|car[oa]s?)$/, "down", "amount"],
  [/^(?:low|lower|small|smaller|cheap|menor(?:es)?|baj[oa]s?|pequen[oa]s?|barat[oa]s?)$/, "up", "amount"],
];
/** "The last invoice" is the newest one; "the last one" is the one at the bottom. */
const LAST = /^(?:last|ultim[oa])$/;
const SORTS = /^(?:sort|sorted|sorting|order|ordered|arrange|arranged|organize|organized|rank|ranked|ordena\w*|organiza\w*|acomoda\w*)$/;
const AROUND = set(
  "show me us the a an put give get list table them it these those this that ones one with from to in at on top of and then now please can could you i want need see view first most least less open pull up check muestra muestrame ensename ver ve abre abreme pon ponme dame quiero necesito los las la el lo de del al en para que y mas menos primero primeros primera primeras arriba orden lista tabla ahora luego sean",
);
const AZ = / (?:de la )?a (?:to |through |a la |la )?z /;
const ZA = / (?:de la )?z (?:to |through |a la |la )?a /;
const FLIP =
  /^(?:(?:now|and|please) )*(?:reverse|flip|invert|turn)(?: it| them| this| that| the list| the order| the sorting| around| list| order)*$|^(?:(?:now|and|sort|order|show|put|it|them|in|the) )*(?:other way(?: around| round)?|opposite way|opposite order|reverse order|backwards)$|^(?:(?:ahora|y|ordena\w*|pon\w*) )*(?:al reves|al contrario|en orden inverso|a la inversa)$|^(?:ahora )?(?:invierte|invertir|inviertel[oa]s?|voltea|volteal[oa]s?)(?: el orden| la lista| esto)?$/;

/** "Sort by date", "newest first", "de mayor a menor", "a to z": every word has to be about that. `nouns`: what the list holds; without it the name of the list was cut out. */
export function readOrder(said: string[], nouns?: Set<string>): Order | null {
  const text = said.join(" ");
  if (FLIP.test(text)) return { by: [], way: "flip", said: text };
  const letters = AZ.test(` ${text} `) ? "up" : ZA.test(` ${text} `) ? "down" : undefined;
  const n = letters
    ? ` ${text} `
        .replace(letters === "up" ? AZ : ZA, " ")
        .split(" ")
        .filter(Boolean)
    : said;
  const named = !nouns || n.some((w) => nouns.has(w));
  const cut = n.findIndex((w) => /^(?:by|por)$/.test(w));
  const by: string[] = [];
  let way: "up" | "down" | undefined = letters;
  let base = letters ? "name" : "";
  let ends = 0;
  let sure = letters !== undefined || n.some((w) => /^(?:first|primer[oa]s?|top|arriba)$/.test(w));
  for (const [i, w] of n.entries()) {
    const before = n[i - 1] ?? "";
    const least = /^(?:least|less|menos)$/.test(before);
    const whole = ENDS.find(([is]) => is.test(w)) ?? (named && LAST.test(w) && !(cut >= 0 && i > cut) ? ([LAST, "down", "date"] satisfies End) : undefined);
    const end = whole ?? HALF_ENDS.find(([is]) => is.test(w));
    if (end) {
      if (!ends++ && !letters) [way, base] = [least ? (end[1] === "up" ? "down" : "up") : end[1], end[2]];
      if (whole || least || ends > 1 || /^(?:most|mas)$/.test(before)) sure = true;
    } else if (cut >= 0 && i > cut) {
      if (!AROUND.has(w) || (w === "first" && n[i + 1] === "name")) by.push(w);
    } else if (!(i === cut || AROUND.has(w) || isSmall(w) || SORTS.test(w) || nouns?.has(w))) return null;
  }
  // "Invoices by Parker" is no order.
  const known = by.length > 0 && by.length <= 3 && (n.some((w) => SORTS.test(w)) || COLUMNS.some((g) => g.includes(by.join(" "))));
  if (by.length ? !known : !way || (!sure && !n.some((w) => SORTS.test(w)))) return null;
  return { by: by.length ? by : base ? [base] : [], way, said: by.join(" ") || base || text };
}
const single = (name: string) => [name.replace(/ies$/, "y"), name.replace(/es$/, ""), name.replace(/s$/, "")].filter((x) => x !== name);
const pageNames = (page: Page) => [...page.names.en, ...page.names.es].map(plain);
/** "Open the latest invoice", "the newest one": only that one, and it opens. */
export function sorting(order: Order, n: string[], page: Page): Extract<Command, { do: "sort" }> {
  const text = n.join(" ");
  const one =
    pageNames(page)
      .flatMap(single)
      .some((x) => new RegExp(`\\b${x}$`).test(text)) ||
    /\bone$/.test(text) ||
    (/^(?:open|abre|abreme)\b/.test(text) && !pageNames(page).some((x) => text.endsWith(x)));
  const open = one && order.way !== undefined && order.way !== "flip" && !/\b(?:by|por|first|primer[oa]s?|sort\w*|order\w*|z)\b/.test(text);
  return { do: "sort", ...order, ...(open ? { open } : {}) };
}

export type Here = { page: Page; list?: ListPage; /** One record, not the list of them. */ record: boolean };
export function hereOf(screen: Screen, catalog: Catalog): Here | null {
  const path = screen.here?.() ?? "";
  const page = pageAt(path, catalog);
  return page && { page, list: catalog.lists.find((l) => l.page === page.id), record: path !== page.href.split("?")[0] };
}

function onList(words: Word[], n: string[], here: Here): Everyday | null {
  const { page, list: l } = here;
  const text = n.join(" ");
  if (l && !here.record) {
    const called = pageNames(page).flatMap((x) => [x, ...single(x)]);
    const nouns = new Set(called.flatMap((x) => x.split(" ")));
    const order = readOrder(n, nouns);
    if (order) return { command: sorting(order, n, page), lang: langOf(n) };
    const f = takeFilters(words);
    const id = f.found.find((x) => l.filters?.[x] && x !== "all");
    // "Only the unpaid invoices", on the invoices.
    if (id && f.rest.length && f.rest.every((w) => ONLY.has(w.n) || called.includes(w.n))) return { command: { do: "list", page, list: l, filter: id }, lang: langOf(n) };
    // "The unpaid ones, oldest first"
    const then = id
      ? readOrder(
          f.rest.map((w) => w.n).filter((w) => !ONLY.has(w) || /^(?:to|by|por|de|a)$/.test(w)),
          nouns,
        )
      : null;
    if (id && then) return { command: { do: "list", page, list: l, filter: id }, lang: langOf(n), then: [sorting(then, n, page)] };
    const one = l.search ? ONE_OF.exec(text) : null;
    if (one) {
      const q = trimSmall(words.slice(words.length - one[1]!.split(" ").length));
      if (q.length && q.length <= 5) return { command: { do: "list", page, list: l, q: say(q), open: true }, lang: langOf(n), free: true };
    }
    // "Only Parker's", "solo las de Parker"
    const just =
      l.search && !f.found.length
        ? /^(?:show me |show |muestrame |ver )?(?:(?:(?:only|just|solo|solamente) )?(?:the ones?|those|los|las) (?:for|of|from|de|del) (.+)|(?:only|just|solo|solamente) (\S+(?: \S+)?s))$/.exec(text)
        : null;
    if (just && (just[1] || /['’]s$/.test(words.at(-1)!.o))) {
      const said = (just[1] ?? just[2])!.split(" ").length;
      const q = trimSmall(words.slice(words.length - said)).map((w, i, all) => (i === all.length - 1 && /['’]s$/.test(w.o) ? { o: w.o.slice(0, -2), n: w.n.replace(/s$/, "") } : w));
      if (q.length && q.length <= 3) return { command: { do: "list", page, list: l, q: say(q) }, lang: langOf(n), free: true };
    }
    const by = /^(?:filter|filter it|filter them|filter the list|filtra|filtrar) (?:by|for|with|por|con) (.+)$/.exec(text);
    if (by && l.search && !f.found.length) {
      const q = trimSmall(words.slice(words.length - by[1]!.split(" ").length));
      if (q.length && q.length <= 4) return { command: { do: "list", page, list: l, q: say(q) }, lang: langOf(n), free: true };
    }
    const paged = PAGE.exec(text) ?? NTH_PAGE.exec(text);
    const nth = paged ? (readNumber([paged[1]!])?.value ?? ordinal(paged[1]!)) : null;
    if (nth && nth > 0 && nth < 1000) return { command: { do: "page", n: nth }, lang: langOf(n) };
  }
  return null;
}
/** "Print it", "download the PDF", "export this". */
function files(words: Word[], n: string[], screen: Screen): Everyday | null {
  const job = (Object.keys(FILES) as FileJob[]).find((x) => FILES[x].verb.test(n[0]!) && n.slice(1).every((w) => FILE.has(w)));
  if (!job) return null;
  const all = screen.buttons();
  const hit = fileNames(job, n.join(" "))
    .map((name) => all.filter((b) => name.test(b.join(" "))).sort((a, b) => a.length - b.length)[0])
    .find(Boolean);
  return { command: { do: "press", words: hit ?? [n[0]!], said: say(words), verb: true, file: job }, lang: langOf(n) };
}

const SPANISH = set(
  "abre muestrame muestra ensename solo solamente los las el la por filtra filtrar ordena ordenar organiza pagina exporta exportar imprime imprimir descarga descargar donde que quien como dame ver busca selecciona elige escoge estan esta son unicamente de en orden al reves contrario inverso inversa invierte invertir voltea alfabetico alfabeticamente ascendente descendente mayor mayores menor menores mas primero primeros primera primeras ordenalo ordenalos ordenala ordenalas imprimelo imprimela descargalo descargala exportalo exportala",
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
  const made = remind(words, n, catalog) ?? spent(words, n, catalog);
  // "Print it", in a form: its button, and never what goes in a box.
  if (made || busy) return made ?? files(words, n, screen);
  const paid = cameIn(words, n, catalog);
  if (paid) return paid;
  // "What is their phone number?"
  const reach = readReach(
    words,
    () => true,
    () => true,
  );
  if (reach && !reach.name) return { command: { do: "tell", what: reach.what ?? "phone" }, lang: askedIn(` ${n.join(" ")} `, langOf(n)) };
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
  const got = (here && onList(words, n, here)) ?? files(words, n, screen);
  if (got) return got;
  if (here) {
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
const TELLS = /^(that|because|says|saying|has|have|wants|needs|cant|cannot|is|are|was|que|porque|dice|tiene|quiere|necesita|no|esta|estan)$/;
/** "De la" in "Maria de la Cruz" is a part of the name. */
const inName = (who: Word[], i: number) => {
  const next = who.slice(i).find((w) => !/^(de|del|la|las|los|van|von|da|dos|y|and)$/.test(w.n));
  return next !== who[i] && next !== undefined && /^\p{Lu}/u.test(next.o);
};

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
  // "A ticket for Morgan the gate is broken": the name ends where the sentence begins.
  if (what.id === "Ticket" && !about.length) {
    const end = who.findIndex((w, i) => i > 0 && !inName(who, i) && (isSmall(w.n) || TELLS.test(w.n) || (/^\p{Lu}/u.test(who[0]!.o) && /^\p{Ll}/u.test(w.o))));
    if (end > 0) {
      about = who.slice(end);
      who = who.slice(0, end);
    }
  }
  while (about.length && (isSmall(about[0]!.n) || FOR.test(about[0]!.n) || /^(that|because|says|saying|que|porque|dice)$/.test(about[0]!.n))) about = about.slice(1);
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
