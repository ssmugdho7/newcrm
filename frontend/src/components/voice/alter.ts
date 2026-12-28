/**
 * Voice commands, part 26: "change Alex's phone number to…", "set the hourly rate of Sam to 25", "make Alex an
 * administrator", "our address is now…". Any box of any record, and any setting. What is a name and what is a box
 * is often only clear once the record is found, so this gives every reading, the likely ones first. Pure code.
 */
import { kindOf, type Part } from "./fields";
import { isLabel } from "./labels";
import { isSmall, ordinal, readNumber, say, type Lang, type Word } from "./words";
import type { Command } from "./understand";

/** What kind of record it was called: "the vendor ABC Supply". */
export type Kind = { id: string; href: string; used: number };
export type Try = {
  /** Whose: a name. */ who?: string;
  /** "The second one's phone": a row of the list. */ n?: number;
  /** The same with the kind in it: "Home Depot" is no page. */ full?: string;
  kind?: { id: string; href: string };
  /** "My phone number", "our phone number". */ place?: "mine" | "company";
  /** "His phone number", "the phone number of this customer": the record on the screen. */ here?: boolean;
  /** Which one, when they chose between some. */ at?: { href: string; row?: string };
  field: string[];
  value: Word[];
  /** Only a guess where the name ends. */ loose?: boolean;
  /** "The adjuster's phone" may be a box of what is open: only one with all these words. */ whole?: boolean;
};
export type AlterCommand = {
  do: "alter";
  tries: Try[];
  /** "…and the email to…" */ more: Part[];
  /** What it means when there is no such record or box. */ or?: Command;
};

const list = (text: string) =>
  text
    .split(",")
    .map((p) => p.split(" "))
    .sort((a, b) => b.length - a.length);
const VERBS = {
  en: list("change,update,set,make,put,correct,fix,modify,edit,adjust,replace,switch,move,rewrite,reset"),
  es: list(
    "cambia,cambiar,cambie,cambiale,cambiame,actualiza,actualizar,actualice,actualizale,modifica,modificar,modifique,corrige,corregir,corrija,edita,editar,pon,poner,ponga,ponle,ponme,establece,establecer,fija,fijar,ajusta,ajustar,reemplaza,haz,hazlo",
  ),
};
/** After these a value can come without "to": "make his rate 25". */
const BARE = /^(set|make|put|pon|ponle|poner|ponga|ponme)$/;
const JOIN = { en: new Set("to as is into equals be".split(" ")), es: new Set("a en por como es sea al".split(" ")) };
const OF = { en: new Set(["of", "for"]), es: new Set(["de", "del", "para", "a", "al"]) };
const ARTICLE = new Set("the el la los las lo a an un una this that these those este esta ese esa".split(" "));
const NOW = new Set("now currently changed should ahora ya debe".split(" "));
const THEIRS = new Set("his her their its him them this that it su sus este esta esto ese esa".split(" "));
const MINE = new Set("my mine mi mis".split(" "));
const OURS = new Set("our ours nuestro nuestra nuestros nuestras".split(" "));
const FIRM = new Set("company business office firm empresa compania negocio oficina".split(" "));
const SAME_ONE = new Set(
  "customer client lead contact invoice estimate proposal project task job ticket record staff member employee person vendor cliente prospecto contacto factura presupuesto propuesta proyecto tarea trabajo registro empleado proveedor persona one".split(
    " ",
  ),
);
const AND = new Set(["and", "y", "e", "then", "luego", "also", "tambien"]);

const n = (words: Word[]) => words.map((w) => w.n);
const owns = (w: Word) => /['’]s$|s['’]$/.test(w.o);
const bare = (w: Word): Word => (owns(w) ? { o: w.o.replace(/['’]s$|['’]$/, ""), n: /['’]s$/.test(w.o) ? w.n.replace(/s$/, "") : w.n } : w);
const trim = (words: Word[]) => {
  let out = words;
  while (out.length > 1 && ARTICLE.has(out[0]!.n)) out = out.slice(1);
  while (out.length > 1 && ARTICLE.has(out.at(-1)!.n)) out = out.slice(0, -1);
  return out;
};

export type Kinds = (words: string[]) => Kind | null;

const LINE = /^(item|line|articulo|linea|renglon)$/;
const isNth = (w?: string) => Boolean(w && (/^\d+$/.test(w) || readNumber([w]) || ordinal(w)));
/** "The price of item 2", "the second line": a line of the form that is open, never somebody's name. "Address line 2" is a box. */
const ofLine = (words: Word[]) =>
  n(words.map(bare)).some((w, i, all) => LINE.test(w) && ((isNth(all[i + 1]) && (!i || isSmall(all[i - 1]!))) || (isNth(all[i - 1]) && (i < 2 || isSmall(all[i - 2]!)))));
/** Who it is about: a name, with or without what they are. */
function whose(raw: Word[], kinds: Kinds): Array<Pick<Try, "who" | "n" | "full" | "kind" | "place" | "here">> {
  const own = trim(raw.map((w, i) => (i === raw.length - 1 ? bare(w) : w)));
  if (!own.length || own.length > 9) return [];
  const said = n(own);
  if (said.length === 1 && (MINE.has(said[0]!) || /^(me|myself|yo)$/.test(said[0]!))) return [{ place: "mine" }];
  const core = said.filter((w) => !OURS.has(w) && !isSmall(w));
  if (core.length === 1 && FIRM.has(core[0]!)) return [{ place: "company" }];
  if (THEIRS.has(raw[0]!.n) && (raw.length === 1 || said.every((w) => THEIRS.has(w) || SAME_ONE.has(w)))) return [{ here: true }];
  if (said.every((w) => THEIRS.has(w) || SAME_ONE.has(w) || isSmall(w))) return [{ here: true }];
  // "The first one's phone", "the third customer's email"
  const nth = said.length <= 2 ? ordinal(said[0]!) : null;
  if (nth && (said.length === 1 || SAME_ONE.has(said[1]!))) return [{ n: nth }];
  const front = kinds(said);
  if (front && front.used === said.length) return [{ here: true }];
  const out: ReturnType<typeof whose> = [];
  if (front) {
    let rest = own.slice(front.used);
    while (rest.length > 1 && /^(named|called|llamado|llamada|number|numero|for|of|de|para)$/.test(rest[0]!.n)) rest = rest.slice(1);
    out.push({ who: say(rest), full: say(own), kind: { id: front.id, href: front.href } });
  }
  // "The Support department", "the roof repair project".
  for (const used of [2, 1])
    if (said.length > used) {
      const back = kinds(said.slice(-used));
      if (back?.used !== used || isSmall(said.at(-used - 1)!)) continue;
      // Before a name stands what it is; behind it as well, when it is said like that: "the Support department's".
      out.unshift({ who: say(own.slice(0, -used)), full: say(own), kind: { id: back.id, href: back.href } });
      break;
    }
  return out.length ? out : [{ who: say(own) }];
}

/** The readings of what stands before the value: "Alex's phone number", "the phone number of Alex". */
function subjects(raw: Word[], kinds: Kinds, lang: Lang, giving = false): Array<Omit<Try, "value">> {
  const words = trim(raw);
  const out: Array<Omit<Try, "value">> = [];
  const field = (list: Word[]) => n(trim(list)).filter((w, i, all) => !(i === all.length - 1 && all.length > 1 && w === "field"));
  const add = (who: Word[], what: Word[], loose = false) => {
    const box = field(what);
    if (!who.length || !box.length || box.length > 8 || box.every((w) => isSmall(w) || THEIRS.has(w))) return;
    if (loose && (isSmall(who.at(-1)!.n) || isSmall(what[0]!.n))) return;
    for (const of of whose(who, kinds)) out.push({ ...of, field: box, ...(loose ? { loose } : {}) });
  };
  if (ofLine(words)) return [{ field: field(words) }];
  const first = words[0]!.n;
  if ((MINE.has(first) || OURS.has(first)) && words.length > 1) {
    let rest = words.slice(1);
    if (OURS.has(first) && rest.length > 1 && FIRM.has(rest[0]!.n) && !/^(name|nombre)$/.test(rest[1]!.n)) rest = rest.slice(1);
    return [{ place: MINE.has(first) ? "mine" : "company", field: field(rest) }];
  }
  // "The company phone number"; "the company name" keeps its name.
  if (FIRM.has(first) && words.length > 1) out.push({ place: "company", field: field(/^(name|nombre)$/.test(words[1]!.n) ? words : words.slice(1)) });
  if (THEIRS.has(raw[0]!.n) && raw.length > 1 && !/^(this|that|este|esta|ese|esa)$/.test(raw[0]!.n)) return [{ here: true, field: field(raw.slice(1)) }];
  const own = words.findLastIndex((w, i) => i < words.length - 1 && owns(w));
  if (own >= 0) {
    add(words.slice(0, own + 1), words.slice(own + 1));
    if (words.length <= 5) out.push({ field: field(words.map(bare)), whole: true });
  } else {
    const ofs: Array<Omit<Try, "value">> = [];
    for (let i = words.length - 2; i >= 1; i--) {
      if (!OF[lang].has(words[i]!.n) || (/^(a|al)$/.test(words[i]!.n) && !giving)) continue;
      const at = out.length;
      add(words.slice(i + 1), words.slice(0, i));
      ofs.push(...out.splice(at));
    }
    // Names of boxes have "of" in them, too: the reading with a box that is known goes first.
    out.push(...ofs.filter((t) => isLabel(t.field)), ...ofs.filter((t) => !isLabel(t.field)));
  }
  if (own < 0 && !field(words).every((w) => isSmall(w) || THEIRS.has(w))) out.push({ field: field(words) });
  // "Alex phone number": nothing says where the name ends.
  if (own < 0 && words.length > 1) {
    const cuts = [4, 3, 2, 1].filter((k) => k < words.length);
    const known = cuts.filter((k) => isLabel(n(words.slice(-k))));
    for (const k of [...known, ...(known.length ? [] : cuts.filter((c) => c < 3).toReversed())]) add(words.slice(0, -k), words.slice(-k), true);
  }
  return out;
}

/** "…to 305 555 0100 and the email to…": the next box begins there. */
function split(value: Word[], lang: Lang): { value: Word[]; more: Part[] } {
  for (let i = 1; i < value.length - 2; i++) {
    if (!AND.has(value[i]!.n)) continue;
    let from = i + 1;
    while (
      from < value.length - 1 &&
      (ARTICLE.has(value[from]!.n) || THEIRS.has(value[from]!.n) || MINE.has(value[from]!.n) || OURS.has(value[from]!.n) || AND.has(value[from]!.n))
    )
      from++;
    for (const k of [4, 3, 2, 1]) {
      const name = n(value.slice(from, from + k));
      if (name.length < k || from + k >= value.length || !isLabel(name)) continue;
      const joined = JOIN[lang].has(value[from + k]!.n);
      if (!joined && !["phone", "email", "city", "zip"].includes(kindOf(name.join(" ")) ?? "")) continue;
      const rest = value.slice(from + k + (joined ? 1 : 0));
      if (!rest.length) continue;
      const next = split(rest, lang);
      const kind = kindOf(name.join(" "));
      return { value: value.slice(0, i), more: [{ label: name, ...(kind ? { kind } : {}), value: next.value }, ...next.more] };
    }
  }
  return { value, more: [] };
}
const yes = (on: boolean): Word[] => [{ o: on ? "yes" : "no", n: on ? "yes" : "no" }];

export function readAlter(words: Word[], kinds: Kinds, said: Lang): { command: AlterCommand; lang: Lang; /** Says clearly whose it is. */ clear: boolean } | null {
  const all = n(words);
  for (const lang of said === "es" ? (["es", "en"] as const) : (["en", "es"] as const)) {
    const verb = VERBS[lang].find((v) => v.every((w, i) => all[i] === w));
    // "Alex's phone number is…": without a verb it has to say whose, and "is".
    const body = words.slice(verb?.length ?? 0);
    if (body.length < 3) continue;
    const admin = /^(?:(?:make|set) (.+?) (?:as )?(?:an? |the )?(?:admin|administrator)|(?:haz|pon) (?:a )?(.+?) (?:como )?administrador[a]?)$/.exec(all.join(" "));
    if (admin && verb) {
      const end = all.findLastIndex((w) => /^admin/.test(w));
      let name = words.slice(verb.length, end);
      while (name.length > 1 && /^(a|an|as|the|como)$/.test(name.at(-1)!.n)) name = name.slice(0, -1);
      if (lang === "es" && name[0]?.n === "a") name = name.slice(1);
      const of = whose(name, kinds)[0];
      if (of?.who) return { command: { do: "alter", tries: [{ ...of, field: ["administrator"], value: yes(true) }], more: [] }, lang, clear: true };
    }
    // "Make a note", "put a reminder", "set up".
    if (
      verb &&
      BARE.test(verb[0]!) &&
      /^(a|an|un|una|new|up|in|on|it|this|lo|la|nuevo|nueva|sure)$/.test(body[0]!.n) &&
      !(verb[0] === "ponle" || (lang === "es" && body[0]!.n === "la"))
    )
      continue;
    const giving = /le$/.test(verb?.[0] ?? "") || verb?.[0] === "pon";
    const tries: Try[] = [];
    let more: Part[] = [];
    let joins = 0;
    for (let i = 1; i < body.length - 1 && joins < 3; i++) {
      if (!JOIN[lang].has(body[i]!.n)) continue;
      // "Should be", "is now", "has changed to".
      let end = i;
      while (end > 1 && NOW.has(body[end - 1]!.n)) end--;
      let from = i + 1;
      while (from < body.length - 1 && NOW.has(body[from]!.n)) from++;
      const subject = body.slice(0, end);
      // "From 5 to 7": what it was does not matter.
      const old = subject.findIndex((w, k) => k > 0 && (w.n === "from" || (lang === "es" && w.n === "de" && /^\d/.test(subject[k + 1]?.n ?? ""))));
      const found = subjects(old > 0 ? subject.slice(0, old) : subject, kinds, lang, giving);
      const cut = split(body.slice(from), lang);
      if (!joins) more = cut.more;
      joins++;
      if (joins > 1 && more.length) break;
      tries.push(...found.map((t) => ({ ...t, value: cut.value })));
    }
    // "Make Alex's hourly rate 25", "ponle a Alex el teléfono 305…"
    if (verb && BARE.test(verb[0]!)) {
      const own = body.findIndex((w, i) => i < body.length - 2 && owns(w));
      const to = giving && /^(a|al)$/.test(body[0]!.n) ? body.findIndex((w, i) => i > 1 && /^(el|la|los|las|un|una)$/.test(w.n)) : -1;
      const who = own >= 0 ? body.slice(0, own + 1) : to > 0 ? body.slice(1, to) : null;
      const rest = who && trim(body.slice(own >= 0 ? own + 1 : to + 1));
      const of = who && whose(who, kinds)[0];
      const size = rest && [5, 4, 3, 2, 1].find((k) => k < rest.length && isLabel(n(rest.slice(0, k))));
      if (of && rest && size && !JOIN[lang].has(rest[size]!.n)) tries.unshift({ ...of, field: n(rest.slice(0, size)), value: rest.slice(size) });
    }
    const sure = (t: Try) => Boolean(t.who || t.n || t.here || t.place) && !t.loose;
    const real = tries.filter((t) => t.value.length);
    if (!real.length || (!verb && !real.some((t) => sure(t) && isLabel(t.field)))) continue;
    if (!verb) {
      // "The roof of the garage is leaking" is talk.
      const known = real.filter((t) => sure(t) && isLabel(t.field));
      const strong = known.filter((t) => t.place || (t.here && words.some((w) => THEIRS.has(w.n))) || words.some(owns) || /\d|@/.test(say(t.value)));
      if (!strong.length || QUESTION.test(all[0]!)) continue;
      return { command: { do: "alter", tries: strong, more }, lang, clear: true };
    }
    // What was said clearly, and with a box that exists, goes first.
    const rank = (t: Try) => (sure(t) ? 0 : 2) + (isLabel(t.field) ? 0 : 1);
    return {
      command: {
        do: "alter",
        tries: real
          .map((t, i) => ({ t, i }))
          .sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i)
          .map((x) => x.t),
        more,
      },
      lang,
      clear: real.some((t) => sure(t) && (isLabel(t.field) || (t.who !== undefined && words.some(owns)))),
    };
  }
  return null;
}
const QUESTION = /^(what|who|when|where|why|how|which|is|are|does|do|if|que|quien|cual|cuando|donde|como|si)$/;

/** "Turn off show on table", for a switch that is not on this screen. */
export const readSwitch = (name: Word[], on: boolean, kinds: Kinds, lang: Lang): AlterCommand => ({
  do: "alter",
  tries: subjects(name, kinds, lang).map((t) => ({ ...t, value: yes(on) })),
  more: [],
});
