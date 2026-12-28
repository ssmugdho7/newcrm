/**
 * Voice commands: three small readers for `once` (understand.ts). Counting ("how many leads do I
 * have?"), choosing from the list that is open ("the second one", "Northstar"), and "create one",
 * which is about the page on the screen. Pure code.
 */
import { ways } from "./fields";
import { findName, takeFilters, type Catalog, type Command, type Create, type FilterId, type Page } from "./understand";
import { alike, isSmall, matchName, ordinal, plain, readNumber, say, words, type Word } from "./words";

const list = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const set = (text: string) => new Set(text.split(" "));
const starts = (n: string[], all: string[][], from = 0) => all.find((p) => p.length <= n.length - from && p.every((w, i) => n[from + i] === w)) ?? null;

/* ------------------------------------------------------------------ how many */

const ASKS = list(
  "show me,show us,show,tell me,tell us,let me know,let me see,let me check,give me,get me,find out,check,see,do you know,i want to know,i want to see,i need to know,say,what is,whats,what are,whats the,what is the,count me,open and tell me,dime,dinos,muestrame,muestra,quiero saber,quiero ver,necesito saber,dame,sabes,revisa,checa,cual es,cual es el,cual es la,ensename,mira,ve",
);
const MANY = list(
  "any,do we have any,do i have any,are there any,is there any,have we got any,did we get any,how many,how many of,how money,how manny,how minnie,how many are the,the number of,number of,total number of,the total number of,count of,the count of,count,count the,count my,count all,cuantos,cuantas,cuanto,cuanta,cuantos son,numero de,el numero de,cantidad de,la cantidad de,total de,el total de,cuenta,cuentame,contar,cuenta los,cuenta las,hay,hay alguna,hay algun,hay algunas,hay algunos,tengo alguna,tengo algun,tenemos alguna,tenemos algun",
);
const ANY = /^(any|do|are|is|have|did|hay|tengo|tenemos)$/;
const MUCH = list(
  "how much,how much money,the total of,total amount of,the total amount of,the amount of,the value of,sum of,the sum of,how much is,how much are,cuanto dinero,cuanto suman,cuanto es,cuanto vale,cuanto valen,cuanto me,cuanto nos,cuanto le,la suma de,el monto de,el valor de",
);
/** Words around the question that say nothing about which ones. */
const AROUND = set(
  "do does did i we you they have has had got get are is am was were be been being there in on at of the a an my our your total currently right now so far today's system crm app account accounts exist existing registered left still here list lists them it all to what that which moment please altogether any number me us and just only will would who come came comes get getting new made make created added sent send works work working tengo tenemos tiene tienen hay en el la los las que estan esta son sistema ahora mismo actualmente registrados registradas hemos he mi mis nuestro nuestros nuestras un una unos me nos se le les y de del al por para lista cuenta momento existen existe totales ya aqui",
);
const NOT_A_COUNT = set("can could should may import take takes cost costs users allowed limit days hours minutes times puedo puede puedes podemos debo dias horas minutos veces cuesta");
/** A time the lists cannot be cut to: then the number is of all of them, and that is said. */
const WHEN = list(
  "this month,last month,this week,last week,this year,last year,next week,next month,today,yesterday,tomorrow,so far this year,este mes,el mes pasado,esta semana,la semana pasada,este ano,el ano pasado,hoy,ayer,proxima semana,proximo mes",
);
/** "How many proposals did we send?": the ones that are sent. */
const DID: Record<string, FilterId> = {
  send: "sent",
  accept: "accepted",
  win: "won",
  lose: "lost",
  finish: "finished",
  complete: "finished",
  sign: "signed",
  pay: "paid",
  enviamos: "sent",
  ganamos: "won",
  perdimos: "lost",
  terminamos: "finished",
};

type Count = Extract<Command, { do: "count" }>;
/** "How many unpaid invoices do I have?", "cuántos clientes tengo", "how much do they owe me". `here`: the list on the screen, for "how many are there?". */
export function count(said: Word[], catalog: Catalog, here: Page | null = null): Count | null {
  const n = said.map((w) => w.n);
  let from = 0;
  for (let again = starts(n, ASKS); again; again = starts(n, ASKS, from)) from += again.length;
  while (from < n.length && (n[from] === "the" || n[from] === "el")) from++;
  const much = starts(n, MUCH, from);
  // "Customer count", "total customers"
  const tail = /^(count|total|number|totals)$/.test(n.at(-1) ?? "") && n.length - from >= 2 && n.length - from <= 4;
  const many = much ? null : (starts(n, MANY, from) ?? (n[from] === "total" && n.length > from + 1 ? ["total"] : tail ? [] : null));
  if (!much && !many) return null;
  const body = said.slice(from + (much ?? many)!.length, tail && !many?.length ? -1 : undefined);
  const w = body.map((x) => x.n);
  if ((!w.length && !here) || (w.some((x) => NOT_A_COUNT.has(x)) && !much)) return null;
  const pages = catalog.pages.filter((p) => !p.id.startsWith("report"));
  const listed = pages.filter((p) => catalog.lists.some((l) => l.page === p.id));
  // "Contacts" is close to "contracts", which has a list; the exact name still wins.
  const hit = [findName(w, listed), findName(w, pages)].find((m) => m && m.score >= 0.9) ?? null;
  // "Cuánto debemos": one of a thing you cannot count is money.
  const money = (Boolean(much) || /^cuant[oa]$/.test(n[from] ?? "")) && !/^(time|tiempo)$/.test(w[0] ?? "");
  const make = (page: Page | undefined, rest: Word[]): Count | null => {
    if (!page) return null;
    const l = catalog.lists.find((x) => x.page === page.id);
    let some = rest.map((x) => (DID[x.n] && l?.filters?.[DID[x.n]!] ? { o: DID[x.n]!, n: DID[x.n]! } : x));
    let loose = false;
    const f = takeFilters(some);
    const at = f.found.findIndex((id) => l?.filters?.[id]);
    if (at < 0 && f.found.some((id) => !["all", "mine", "today", "week"].includes(id))) loose = true;
    some = f.found.includes("today") || f.found.includes("week") ? some : f.rest;
    for (const p of WHEN) if (some.some((_, i) => p.every((x, k) => some[i + k]?.n === x))) loose = at < 0 || !["today", "week"].includes(f.found[at]!);
    f.rest = f.rest.filter((x) => !WHEN.some((p) => p.includes(x.n) && loose));
    const q = f.rest.filter((x) => !AROUND.has(x.n) && !isSmall(x.n));
    // "How many invoices does Martinez have?" Anything longer is another question.
    if (q.length > 3 || (q.length && (!l?.search || (many && ANY.test(many[0] ?? ""))))) return null;
    return {
      do: "count",
      page,
      list: l,
      ...(at >= 0 ? { filter: f.found[at] as FilterId, said: f.said[at] } : {}),
      ...(q.length ? { q: say(q) } : {}),
      ...(money ? { money } : {}),
      ...(loose ? { loose } : {}),
    };
  };
  const page = (id: string) => catalog.pages.find((p) => p.id === id);
  if (!hit && /^(people|persons|workers|personas|gente|trabajadores)$/.test(w[0] ?? "")) return make(page("staff"), []);
  if (money) {
    const text = ` ${n.join(" ")} `;
    const owed = page("invoices");
    // Who owes whom.
    if (
      / (owe|owes|owed|debe|deben|debes) (me|us)\b| (me|nos) (debe|deben)\b| (owed to|por cobrar|outstanding|unpaid|sin pagar|sin cobrar)\b/.test(text) &&
      owed &&
      (!hit || ["customers", "invoices", "leads"].includes(hit.item.id))
    )
      return {
        ...make(owed, [])!,
        ...(catalog.lists.find((l) => l.page === "invoices")?.filters?.open ? { filter: "open" as const, said: /(sin|por) (pagar|cobrar)|\bdeben?\b/.test(text) ? "sin pagar" : "open" } : {}),
      };
    if (/ (i|we) owe\b| (debo|debemos)\b/.test(text)) return make(page("vendor_bills"), [{ o: "unpaid", n: "unpaid" }]);
    if (!hit && / (spend|spent|spending|gaste|gasto|gastamos|gastado)\b/.test(text)) return make(page("expenses"), []);
  }
  // "How many are overdue?"
  if (!hit) return here && !ANY.test(many?.[0] ?? "") ? ((c) => (c && !c.q ? { ...c, ...(c.filter ? {} : { here: true }) } : null))(make(here, body)) : null;
  return make(hit.item, [...body.slice(0, hit.at), ...body.slice(hit.at + hit.used)]);
}

/* ------------------------------------------------------------------ choosing from an open list */

export type Menu = { options: string[][]; /** It has a search box, for more than what is shown. */ search: boolean };
const PICK = list(
  "select,choose,pick,click,click on,click the,press,tap,tap on,use,take,get,put,put in,set,set it to,set to,i want,i want the,i need,give me,its,it is,its the,that is,this is,make it,change it to,change to,go with,lets go with,show me,open,add,assign,assign it to,assign to,say,the one called,the one named,the one that says,called,named," +
    "selecciona,seleccionar,seleccioname,elige,elegir,escoge,escoger,escogeme,pon,ponle,ponme,usa,quiero,quiero el,quiero la,es,es el,es la,dale a,dale clic a,haz clic en,agrega,dame,muestrame,toca,presiona,el que se llama,la que se llama,cambia a,cambialo a,cambiala a,asigna a,asignalo a,asignala a,que sea",
);
const LOOK = list("find,find me,search,search for,look for,look up,type,type in,write,enter,busca,buscar,buscame,busca a,escribe,escribir,encuentra");
const DONE = list(
  "done,im done,i am done,finished,ready,ok done,okay done,close the list,close list,close the dropdown,close the drop down,close dropdown,listo,ya,ya esta,termine,cierra la lista,cerrar la lista",
);
const KINDS_SAID = set(
  "customer client lead contact vendor supplier project person one option name named called item choice cliente prospecto contacto proveedor proyecto persona opcion nombre el la",
);

/** Also with the words written together or letter by letter: "north star", "A B C roofing". */
export function near(list: string[]): string[][] {
  const out = ways(list);
  for (let i = 0; i < list.length - 1; i++) out.push([...list.slice(0, i), list[i]! + list[i + 1]!, ...list.slice(i + 2)]);
  const letters = list.findIndex((w) => w.length > 1);
  if (letters > 2 || (letters < 0 && list.length > 2)) out.push([list.slice(0, letters < 0 ? undefined : letters).join(""), ...(letters < 0 ? [] : list.slice(letters))]);
  return out;
}

/** What the words choose. Null when they are not about the list. */
export function menuOption(said: Word[], menu: Menu, buttons: () => string[][]): Extract<Command, { do: "option" }> | { do: "close" } | null {
  const n = said.map((w) => w.n);
  const text = n.join(" ");
  const scored = (list: string[]) => Math.max(0, ...menu.options.flatMap((o) => near(list).map((way) => matchName(way, o))));
  const option = (rest: Word[]): Command & { do: "option" } => ({ do: "option", words: rest.map((w) => w.n), said: say(rest) });
  if (menu.options.some((o) => o.join(" ") === text)) return option(said);
  // "Finished" can be a choice itself.
  if (DONE.some((d) => d.join(" ") === text)) return { do: "close" };
  // "A B C roofing"
  if (n.length > 2 && n.length < 8 && n.slice(0, 3).every((w) => /^\p{L}$/u.test(w)) && scored(n) >= 0.6) return option(said);

  const look = starts(n, LOOK);
  const verb = look ?? starts(n, PICK);
  let rest = said.slice(verb?.length ?? 0);
  // "The customer is Martinez", "I want the Smith one"
  while (rest.length > 1 && (isSmall(rest[0]!.n) || /^(is|es)$/.test(rest[0]!.n))) rest = rest.slice(1);
  if (rest.length > 2 && KINDS_SAID.has(rest[0]!.n) && /^(is|es)$/.test(rest[1]!.n)) rest = rest.slice(2);
  if (rest.length > 1 && /^(one|1)$/.test(rest.at(-1)!.n) && !ordinal(rest.at(-2)!.n) && !KINDS_SAID.has(rest.at(-2)!.n)) rest = rest.slice(0, -1);
  if (!rest.length || rest.length > 7) return null;
  const r = rest.map((w) => w.n);
  // "The second one", "number three", "option 2", "the last customer"
  const numbered = /^(?:number|numero|option|opcion|row|fila) (\w+)$/.exec(r.join(" "));
  const nth = numbered
    ? (readNumber([numbered[1]!])?.value ?? ordinal(numbered[1]!))
    : r.length === 1 || (r.length <= 3 && r.slice(1).every((w) => KINDS_SAID.has(w) || isSmall(w)))
      ? ordinal(r[0]!)
      : null;
  if (nth && nth <= 50 && scored(r) < 0.95) return { do: "option", n: nth, words: [], said: "" };

  for (let i = 0; i < Math.min(3, rest.length); i++) {
    if (i && !KINDS_SAID.has(r[i - 1]!) && !isSmall(r[i - 1]!)) break;
    const s = scored(r.slice(i));
    if (s >= (verb ? 0.55 : 0.7)) return option(rest.slice(i));
  }
  // Not among those shown: look for it, when that is what they asked.
  if (!verb || !menu.search || rest.length > 5 || buttons().some((b) => b.join(" ") === r.join(" "))) return null;
  while (rest.length > 1 && KINDS_SAID.has(rest[0]!.n)) rest = rest.slice(1);
  return rest.every((w) => isSmall(w.n) || /^(this|that|it|one|something|esto|eso|uno|algo)$/.test(w.n)) ? null : option(rest);
}

/* ------------------------------------------------------------------ "create one" */

const ONE = set("one a an the another other new more it un una uno otro otra nuevo nueva mas");
/** "One", "a new one", "otra nueva": the thing itself was named before. How many words it takes, 0 when it is not that. */
export function oneMore(n: string[], from: number): number {
  let to = from;
  while (to < n.length && ONE.has(n[to]!)) to++;
  const said = n.slice(from, to);
  // "Add another item" says what: that is not this.
  const after = n[to];
  if (after && !/^(for|called|named|with|from|of|that|to|about|please|now|here|para|con|de|llamado|llamada|que|aqui|ahora)$/.test(after)) return 0;
  return said.some((w) => /^(one|another|uno|una|otro|otra|nueva|nuevo)$/.test(w)) ? to - from : 0;
}

const bare = (name: string) => words(name).filter((w) => !isSmall(w));
/** What is made on this page: "Proposals" → a proposal. */
export function madeOn(page: Page, catalog: Catalog): Create | null {
  const names = [...page.names.en, ...page.names.es].map(bare);
  const same = (a: string[], b: string[]) => a.length === b.length && a.length > 0 && a.every((w, i) => alike(w, b[i]!) >= 0.95);
  const all = (c: Create) => [...c.names.en, ...c.names.es].map(bare);
  return (
    catalog.creates.find((c) => c.press && c.of === page && c.href === page.href) ??
    catalog.creates.find((c) => all(c).some((x) => names.some((y) => same(x, y)))) ??
    catalog.creates.find((c) => all(c).some((x) => x.length > 1 && names.some((y) => alike(x[0]!, y.at(-1)!) >= 0.95))) ??
    null
  );
}
/** The page at this address: "/admin/leads/12" belongs to Leads. */
export function pageAt(path: string, catalog: Catalog): Page | null {
  const at = catalog.pages.filter((p) => path === p.href.split("?")[0] || (p.href !== "/admin" && path.startsWith(`${p.href.split("?")[0]}/`)));
  return at.sort((a, b) => b.href.length - a.href.length)[0] ?? null;
}
