/**
 * Voice commands, part 1: the words. Plain code, no AI and no network: a sentence is understood
 * in under a millisecond, in English and in Spanish. (The same files run in both CRMs.)
 */
export type Lang = "en" | "es";

/** One heard word: `n` is what we compare (no capitals, accents or punctuation), `o` is what we type into boxes. */
export type Word = { o: string; n: string };

export const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/['’]/g, "")
    .replace(/(\d),(?=\d{3}(\D|$))/g, "$1")
    .replace(/[^\p{L}\p{N}@.$%#+-]+/gu, " ")
    .replace(/(^|\s)[.\-+]+|[.\-+]+(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

export function toWords(text: string): Word[] {
  return text
    .replace(/[¿¡"“”«»()]/g, " ")
    .split(/\s+/)
    .map((raw) => raw.replace(/^[,;:!?.]+|[,;:!?.]+$/g, ""))
    .map((o) => ({ o, n: plain(o) }))
    .filter((w) => w.n);
}

export const words = (text: string) => plain(text).split(" ").filter(Boolean);
export const say = (list: Word[]) => list.map((w) => w.o).join(" ");

/** What browsers often hear instead of the CRM's words. */
const MISHEARD: Array<[string, string]> = [
  ["on paid", "unpaid"],
  ["un paid", "unpaid"],
  ["and paid", "unpaid"],
  ["over due", "overdue"],
  ["over do", "overdue"],
  ["overdo", "overdue"],
  ["the jew", "overdue"],
  ["in voice", "invoice"],
  ["in voices", "invoices"],
  ["voices", "invoices"],
  ["pay roll", "payroll"],
  ["pay role", "payroll"],
  ["sub contracts", "subcontracts"],
  ["sub contract", "subcontract"],
  ["sub contractors", "subcontractors"],
  ["sub contractor", "subcontractor"],
  ["to dos", "todos"],
  ["to do", "todo"],
  ["to-dos", "todos"],
  ["to-do", "todo"],
  ["time sheets", "timesheets"],
  ["time sheet", "timesheet"],
  ["dash board", "dashboard"],
  ["e mail", "email"],
  ["e-mail", "email"],
  ["log in", "login"],
  ["work log", "worklog"],
  ["price list", "pricelist"],
  ["pre supuesto", "presupuesto"],
];
const FIXES = MISHEARD.map(([from, to]) => [from.split(" "), to] as const);
const MAKE_EN = new Set(["create", "add", "new", "make", "a", "an", "handle"]);
/** "New leads today": those that came in, not one to make. */
const SINCE = new Set(["today", "yesterday", "this", "last", "so"]);

/** Put misheard words right, and drop "please", "can you", "por favor"… */
export function tidy(list: Word[]): Word[] {
  const out: Word[] = [];
  // "New lead" at the start often comes in as one of these.
  if (list[0]?.n === "newly" && list.length > 1) list = [{ o: "new", n: "new" }, { o: "lead", n: "lead" }, ...list.slice(1)];
  if (list[0]?.n === "new" && ["lee", "leave"].includes(list[1]?.n ?? "")) list = [list[0], { o: "lead", n: "lead" }, ...list.slice(2)];
  for (let i = 0; i < list.length;) {
    const fix = FIXES.find(([from]) => from.every((w, k) => list[i + k]?.n === w));
    if (fix) {
      // Compare with the right word, but keep what was said: it may be part of a note.
      const said = list
        .slice(i, i + fix[0].length)
        .map((w) => w.o)
        .join(" ");
      out.push({ o: fix[1] === "overdue" ? fix[1] : said, n: fix[1] });
      i += fix[0].length;
      continue;
    }
    const w = list[i]!;
    const before = out.at(-1)?.n ?? "";
    // "Add an expensive 250" and "new lid": only right after a word like "new".
    if (w.n === "expensive" && MAKE_EN.has(before)) out.push({ o: "expense", n: "expense" });
    else if (["lid", "lied", "leed", "led", "leads"].includes(w.n) && ["new", "a"].includes(before) && i <= 3 && !(w.n === "leads" && SINCE.has(list[i + 1]?.n ?? "")))
      out.push({ o: "lead", n: "lead" });
    else if (w.n === "test" && before === "a" && ["create", "add", "new", "make"].includes(out.at(-2)?.n ?? "")) out.push({ o: "task", n: "task" });
    else out.push(w);
    i++;
  }
  return strip(out);
}

const FILLER = [
  "anyway",
  "any way",
  "anyways",
  "actually",
  "basically",
  "alrighty",
  "i want you to go ahead and",
  "i need you to go ahead and",
  "i would like you to",
  "id like you to",
  "i want you",
  "are you able to",
  "are you ready to",
  "is there a way to",
  "i should be able to",
  "we should be able to",
  "you should be able to",
  "you can",
  "you need to",
  "you have to",
  "i have to",
  "we have to",
  "i am trying to",
  "im trying to",
  "i was trying to",
  "i am going to",
  "im going to",
  "we are going to",
  "were going to",
  "i will",
  "ill",
  "why dont you",
  "how about you",
  "for now",
  "one more time",
  "nice",
  "cool",
  "awesome",
  "super",
  "please",
  "ok",
  "okay",
  "hey",
  "hi",
  "hello",
  "so",
  "um",
  "uh",
  "well",
  "now",
  "just",
  "can you",
  "could you",
  "would you",
  "will you",
  "can i",
  "could i",
  "can we",
  "could we",
  "shall we",
  "should we",
  "let me",
  "i want to",
  "i want you to",
  "we need to",
  "we want to",
  "id love to",
  "i would love to",
  "would you mind",
  "do you mind",
  "i was wondering if you could",
  "is it possible to",
  "i was hoping to",
  "try to",
  "listen",
  "hey crm",
  "crm",
  "like",
  "you know",
  "i think",
  "maybe",
  "alright",
  "all right",
  "yeah",
  "done",
  "perfect",
  "good",
  "very good",
  "thats it",
  "there you go",
  "real quick",
  "really quick",
  "quickly",
  "right now",
  "if you can",
  "if possible",
  "for a second",
  "for us",
  "again please",
  "i would like to",
  "i'd like to",
  "id like to",
  "i need to",
  "i need you to",
  "i wanna",
  "let's",
  "lets",
  "let us",
  "go ahead and",
  "help me",
  "help me to",
  "for me",
  "thanks",
  "thank you",
  "entonces",
  "de una vez",
  "necesito que me",
  "te pido que",
  "a ver si",
  "trata de",
  "intenta",
  "tienes que",
  "tengo que",
  "hay que",
  "estoy tratando de",
  "otra vez por favor",
  "si me haces el favor",
  "hazme el favor de",
  "me haces el favor de",
  "genial",
  "por favor",
  "porfa",
  "puedes",
  "podrias",
  "puede",
  "podria",
  "me puedes",
  "me podrias",
  "quiero",
  "quisiera",
  "quiero que",
  "necesito",
  "necesito que",
  "me gustaria",
  "oye",
  "ahora",
  "a ver",
  "bueno",
  "favor de",
  "ayudame a",
  "oye crm",
  "mira",
  "escucha",
  "o sea",
  "pues",
  "dejame",
  "dejanos",
  "podemos",
  "ya",
  "listo",
  "perfecto",
  "muy bien",
  "bien",
  "me dejas",
  "quiero que me",
  "quisiera que",
  "me gustaria que",
  "podrias por favor",
  "si puedes",
  "si es posible",
  "rapido",
  "rapidito",
  "un momento",
  "ahorita",
  "para mi",
  "vale",
  "gracias",
  "hola",
  "tu puedes",
  "vamos a",
]
  .map((f) => plain(f).split(" "))
  .sort((a, b) => b.length - a.length);

export function strip(list: Word[]): Word[] {
  let out = list;
  for (let again = true; again && out.length > 1;) {
    again = false;
    for (const f of FILLER) {
      if (out.length <= f.length) continue;
      if (f.every((w, k) => out[k]!.n === w)) {
        // "Vamos a facturas" is "go to invoices": keep the going.
        out = out.slice(f.length);
        again = true;
        break;
      }
      if (f.length > 1 || ["please", "porfa", "thanks", "gracias", "instead", "mejor", "anyway", "now", "ahora", "ahorita", "quickly", "rapido", "rapidito", "okay", "vale"].includes(f[0]!)) {
        const from = out.length - f.length;
        // "Change the footer text to thank you": there it is what to write.
        if (f.every((w, k) => out[from + k]!.n === w) && !/^(to|as|a|por|como)$/.test(out[from - 1]!.n)) {
          out = out.slice(0, from);
          again = true;
          break;
        }
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ nearly the same word */

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, next[j]!);
    }
    if (best > max) return max + 1;
    row = next;
  }
  return row[b.length]!;
}

const stem = (w: string) => (w.length > 5 && w.endsWith("es") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

/** 1 = the same, 0.9 = plural or singular, lower = a typo or a word cut short, 0 = different. */
export function alike(a: string, b: string): number {
  if (a === b) return 1;
  // "10%" and "10", "$45" and "45", "#12" and "12"
  if (/[$%#]/.test(a + b) && a.replace(/^[$#]|%$/g, "") === b.replace(/^[$#]|%$/g, "")) return 1;
  if (stem(a) === stem(b) || stem(a) === b || a === stem(b)) return 0.95;
  const short = Math.min(a.length, b.length);
  if (short >= 5 && (a.startsWith(b) || b.startsWith(a)) && short / Math.max(a.length, b.length) > 0.55) return 0.85;
  if (/\d/.test(a + b) || short < 5) return 0;
  const max = short >= 8 ? 2 : 1;
  const d = distance(a, b, max);
  return d <= max && a[0] === b[0] ? 0.85 - (d - 1) * 0.1 : 0;
}

const SMALL = new Set(
  "a an the my our your of to in on for and with is this that all some el la los las un una unos unas mi mis de del al a en y con por para este esta todos todas lo le su sus nuestro nuestra".split(
    " ",
  ),
);
export const isSmall = (w: string) => SMALL.has(w);

/** How well a spoken name matches a name on the screen (0–1). Small words do not count. */
export function matchName(spoken: string[], name: string[]): number {
  // "Closed won" for "Closed-Won". "E-mail" stays one word.
  if (!name.some((w) => w.includes("-"))) return match(spoken, name);
  const apart = (list: string[]) => list.flatMap((w) => w.split("-").filter(Boolean));
  return Math.max(match(spoken, name), match(apart(spoken), apart(name)));
}
function match(spoken: string[], name: string[]): number {
  const b = name.filter((w) => !SMALL.has(w));
  // "VAT ten percent" for "VAT 10%"
  const percent = b.some((w) => w.endsWith("%"));
  const a = spoken.filter((w) => !SMALL.has(w) && !(percent && /^(percent|percentage|porciento|ciento)$/.test(w)));
  if (!a.length || !b.length) return spoken.join(" ") === name.join(" ") && spoken.length ? 1 : 0;
  let sum = 0;
  const left = [...b];
  for (const w of a) {
    let at = -1;
    let best = 0;
    left.forEach((x, i) => {
      const s = alike(w, x);
      if (s > best) [best, at] = [s, i];
    });
    if (at < 0) return 0;
    sum += best;
    left.splice(at, 1);
  }
  return (sum / a.length) * (0.7 + 0.3 * (a.length / b.length));
}

/* ------------------------------------------------------------------ names, by how they sound */

/** What is left of a word when only the sounds count that browsers get right: "Ferdows" and "for dose" are the same. */
const bones = (word: string) =>
  word
    .replace(/ph/g, "f")
    .replace(/gh/g, "")
    .replace(/[sc]h|j|g(?=[eiy])/g, "y")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/ck|[cqg]/g, "k")
    .replace(/x/g, "ks")
    .replace(/z/g, "s")
    .replace(/th|d/g, "t")
    .replace(/[bvw]/g, "b")
    .replace(/h/g, "")
    .replace(/^y/, "j")
    .replace(/y(?=[aeiou])/g, "j")
    .replace(/[aeiouy]/g, "")
    .replace(/(.)\1+/g, "$1");
const likeness = (a: string, b: string) => {
  const longest = Math.max(a.length, b.length, 1);
  return 1 - distance(a, b, longest) / longest;
};
const asOne = (a: string, b: string) => {
  if (a === b) return 1;
  const [x, y] = [bones(a), bones(b)];
  return 0.65 * (Math.min(x.length, y.length) < 2 ? likeness(a, b) : likeness(x, y)) + 0.35 * likeness(a, b);
};
/**
 * How much the words sound like a name (0–1). Where a name's words begin and end is often heard wrong, so the spaces do not
 * count, and a first or a last name alone is enough. Names that were meant come out above 0.6, other words below.
 */
export function soundsLike(spoken: string[], name: string[]): number {
  const said = spoken.join("");
  if (said.length < 3 || !name.length) return 0;
  let top = asOne(said, name.join(""));
  for (let many = 1; many < name.length; many++)
    for (let from = 0; from + many <= name.length; from++) {
      const part = name.slice(from, from + many).join("");
      if (part.length > 3) top = Math.max(top, asOne(said, part) * 0.94);
    }
  return top;
}

/* ------------------------------------------------------------------ numbers */

const UNITS: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintiun: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  seiscientos: 600,
  seiscientas: 600,
  setecientos: 700,
  setecientas: 700,
  ochocientos: 800,
  ochocientas: 800,
  novecientos: 900,
  novecientas: 900,
};

/** "250", "$1,250.50", "two hundred fifty", "mil doscientos": the number, and how many words it took. */
export function readNumber(list: string[]): { value: number; used: number } | null {
  const digits = (w: string) => (/^\$?\d[\d,]*(\.\d+)?$/.test(w) ? Number(w.replace(/[$,]/g, "")) : null);
  let i = 0;
  let total = 0;
  let part = 0;
  let seen = false;
  for (; i < list.length; i++) {
    const w = list[i]!;
    const d = digits(w);
    if (d !== null && !Number.isNaN(d)) {
      if (seen && part !== 0) break;
      part += d;
    } else if (w in UNITS && !(!seen && (w === "un" || w === "una" || w === "oh"))) part += UNITS[w]!;
    else if (w === "hundred" && seen) part *= 100;
    else if ((w === "thousand" || w === "mil" || w === "k") && (seen || w === "mil")) {
      total += (part || 1) * 1000;
      part = 0;
    } else if ((w === "million" || w === "millon" || w === "millones") && seen) {
      total += part * 1_000_000;
      part = 0;
    } else if ((w === "and" || w === "y") && seen && (list[i + 1] ?? "") in UNITS) continue;
    else break;
    seen = true;
  }
  return seen ? { value: total + part, used: i } : null;
}

/** Phone digits, spoken one by one ("three oh five…") or heard as numbers ("305 555 01 99"). */
export function readDigits(list: string[]): string {
  let out = "";
  let times = 1;
  for (const w of list) {
    // "Triple five", "doble cero"
    const more = { double: 2, doble: 2, triple: 3 }[w];
    if (more) {
      times = more;
      continue;
    }
    const d = w.replace(/\D/g, "");
    if (d) out += d.length === 1 ? d.repeat(times) : d;
    else if (w in UNITS) out += UNITS[w]! < 10 ? String(UNITS[w]).repeat(times) : String(UNITS[w]);
    else if (w === "o" && out) out += "0";
    times = 1;
  }
  return out;
}

export function phone(list: string[]): string {
  const d = readDigits(list);
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return ten.length === 10 ? `${ten.slice(0, 3)}-${ten.slice(3, 6)}-${ten.slice(6)}` : d;
}

const HOSTS = "gmail|googlemail|yahoo|hotmail|outlook|icloud|aol|live|msn|protonmail|comcast|att|bellsouth|verizon|ymail";
const MISSPELT: Array<[RegExp, string]> = [
  [/\b(g|ge|gee|ji|geo|jay) ?mail\b|\b(jimail|gmel|jimeil|yimeil|yimail|jemail|gimail)\b/g, "gmail"],
  [/\bhot (mail|male)\b/g, "hotmail"],
  [/\bout look\b/g, "outlook"],
  [/\bi cloud\b/g, "icloud"],
  [/\bya (who|hoo)\b/g, "yahoo"],
  [/\s*\b(dot ?com|that com|dot calm|dot come|punto ?com|punto con|punto kom|puntocom)\b/g, ".com"],
];
/** Is there an e-mail address in these words, also when the "at" was not heard? "mary lopez gmail.com" */
export const isMail = (text: string) => {
  const t = MISSPELT.reduce((x, [from, to]) => x.replace(from, to), plain(text));
  return /@/.test(t) || /\s(at|arroba)\s.*(\s(dot|punto)\s|\.\p{L})/u.test(` ${t} `) || new RegExp(`\\S[\\s.]+(${HOSTS})([ .]*(com|net|es))?$`).test(t);
};

/** "john at gmail dot com", "juan arroba gmail punto com", "mary lopez usa gmail.com". */
export function email(text: string): string {
  let t = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[,;]/g, " ")
    .replace(/\s+(all lowercase|all lower case|all together|no spaces|todo junto|todo en minusculas|sin espacios)\b/g, "");
  for (const [from, to] of MISSPELT) t = t.replace(from, to);
  t = t
    .replace(/\s+(at sign|at|arroba|a roba|aroba)\s+/g, "@")
    .replace(/\s+(dot|punto|point)\s+/g, ".")
    .replace(/\s+(underscore|under score|guion bajo)\s+/g, "_")
    .replace(/\s+(dash|hyphen|guion|minus)\s+/g, "-");
  // The "at" was not heard: it stands in front of the provider, or of the last word with a dot in it.
  if (!t.includes("@"))
    t = t
      .replace(new RegExp(`^(.*?[a-z0-9_-])(?:\\s+(?:add|ad|hat|et|a|arriba|roba|arropa|app|that|and))?[\\s.]+((?:${HOSTS})(?:[ .]*(?:com|net|es))?)$`), "$1@$2")
      .replace(/^([^@]*[a-z0-9_-])\s+([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|us|biz|info|co|edu|gov|es|mx|io))$/, "$1@$2");
  return (
    t
      .replace(/\s+/g, "")
      .replace(/^\.+|\.+$/g, "")
      // "gmail com": the dot was not heard.
      .replace(new RegExp(`@(${HOSTS})\\.?(com|net|es)?$`), (_, host: string, end?: string) => `@${host}.${end ?? "com"}`)
  );
}

/* ------------------------------------------------------------------ dates */

const DAYS = ["sunday domingo", "monday lunes", "tuesday martes", "wednesday miercoles", "thursday jueves", "friday viernes", "saturday sabado"].map((d) => d.split(" "));
const MONTHS = [
  "january enero",
  "february febrero",
  "march marzo",
  "april abril",
  "may mayo",
  "june junio",
  "july julio",
  "august agosto",
  "september septiembre",
  "october octubre",
  "november noviembre",
  "december diciembre",
].map((d) => d.split(" "));
const ORDINALS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  primero: 1,
  primer: 1,
  primera: 1,
  segundo: 2,
  segunda: 2,
  tercero: 3,
  tercer: 3,
  tercera: 3,
  cuarto: 4,
  cuarta: 4,
  quinto: 5,
  quinta: 5,
  sexto: 6,
  sexta: 6,
  septimo: 7,
  septima: 7,
  octavo: 8,
  octava: 8,
  noveno: 9,
  novena: 9,
  decimo: 10,
  decima: 10,
  last: -1,
  ultimo: -1,
  ultima: -1,
};
export const ordinal = (w: string): number | null => ORDINALS[w] ?? null;

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (now: Date, days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

/** A time like "3 pm", "at 2:30", "a las 3 de la tarde": "15:00", and the words it took. */
export function readTime(list: string[]): { time: string; used: number } | null {
  let i = 0;
  if (list[0] === "at") i = 1;
  else if (list[0] === "a" && (list[1] === "las" || list[1] === "la")) i = 2;
  if (["noon", "mediodia"].includes(list[i] ?? "")) return { time: "12:00", used: i + 1 };
  const m = /^(\d{1,2})(?::(\d{2}))?(am|pm|a\.m|p\.m)?$/.exec(list[i] ?? "");
  let hour = m ? Number(m[1]) : (UNITS[list[i] ?? ""] ?? NaN);
  if (Number.isNaN(hour) || hour > 23) return null;
  let minute = Number(m?.[2] ?? 0);
  let half = m?.[3]?.replace(/\./g, "");
  const led = i > 0;
  i++;
  if (["thirty", "30"].includes(list[i] ?? "")) {
    minute = 30;
    i++;
  } else if (list[i] === "y" && ["media", "cuarto"].includes(list[i + 1] ?? "")) {
    minute = list[i + 1] === "media" ? 30 : 15;
    i += 2;
  }
  const next = list.slice(i, i + 3).join(" ");
  const tail = /^(am|pm|a\.m\.?|p\.m\.?|a m|p m|in the morning|in the afternoon|in the evening|de la manana|de la tarde|de la noche|de la)/.exec(next)?.[1];
  if (tail) {
    const isPm = /^p|afternoon|evening|tarde|noche/.test(tail);
    half = isPm ? "pm" : "am";
    i += tail.split(" ").length;
  }
  if (!half && !led && !m?.[2]) return null;
  if (half === "pm" && hour < 12) hour += 12;
  if (half === "am" && hour === 12) hour = 0;
  // "At 3" for an appointment is the afternoon.
  if (!half && hour >= 1 && hour <= 6) hour += 12;
  return { time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`, used: i };
}

/** "tomorrow", "next Friday", "December 5", "el 5 de enero", "en 3 días": the day, and how many words it took. */
export function readDate(list: string[], now = new Date()): { day: string; time?: string; used: number } | null {
  const found = dayAt(list, now);
  if (!found) return null;
  const time = readTime(list.slice(found.used));
  return { day: isoDay(found.date), time: time?.time, used: found.used + (time?.used ?? 0) };
}

function dayAt(list: string[], now: Date): { date: Date; used: number } | null {
  let i = 0;
  while (["on", "by", "for", "el", "para", "este", "this", "due", "the", "la"].includes(list[i] ?? "") && i < 3) i++;
  const w = list[i] ?? "";
  const w2 = list[i + 1] ?? "";
  // "2027-01-05", as the AI writes it.
  const iso = /^(20\d{2})-(\d{2})-(\d{2})$/.exec(w);
  if (iso) return { date: new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])), used: i + 1 };
  if (["today", "hoy", "tonight"].includes(w)) return { date: plus(now, 0), used: i + 1 };
  if (w === "tomorrow") return { date: plus(now, 1), used: i + 1 };
  if (w === "pasado" && w2 === "manana") return { date: plus(now, 2), used: i + 2 };
  if (w === "day" && list.slice(i, i + 3).join(" ") === "day after tomorrow") return { date: plus(now, 2), used: i + 3 };
  if (w === "manana") return { date: plus(now, 1), used: i + 1 };
  if (["yesterday", "ayer"].includes(w)) return { date: plus(now, -1), used: i + 1 };
  if ((w === "next" && w2 === "week") || (["proxima", "siguiente"].includes(w) && w2 === "semana")) return { date: plus(now, 7), used: i + 2 };
  if (w === "semana" && ["proxima", "que"].includes(w2)) return { date: plus(now, 7), used: i + (w2 === "que" ? 3 : 2) };
  if (["in", "en", "dentro"].includes(w)) {
    const at = w === "dentro" && w2 === "de" ? i + 2 : i + 1;
    const n = readNumber(list.slice(at)) ?? (["a", "una", "un"].includes(list[at] ?? "") ? { value: 1, used: 1 } : null);
    const unit = n && list[at + n.used];
    const days = unit && (/^(day|dia)s?$/.test(unit) ? 1 : /^(week|semana)s?$/.test(unit) ? 7 : /^(month|mes|months|meses)$/.test(unit) ? 30 : 0);
    if (n && days) return { date: plus(now, n.value * days), used: at + n.used + 1 };
  }
  const next = ["next", "proximo", "proxima", "siguiente"].includes(w);
  const dayWord = next ? w2 : w;
  const day = DAYS.findIndex((d) => d.includes(dayWord));
  if (day >= 0) {
    let used = i + (next ? 2 : 1);
    const ahead = (day - now.getDay() + 7) % 7 || 7;
    if (["proximo", "siguiente"].includes(list[used] ?? "")) used++;
    // "viernes 5 de enero", "Friday January 5": the date itself decides.
    const exact = dayAt(list.slice(used), now);
    if (exact) return { date: exact.date, used: used + exact.used };
    return { date: plus(now, ahead), used };
  }
  const month = MONTHS.findIndex((m) => m.includes(w));
  const nth = (x: string | undefined) => (x === undefined ? NaN : /^\d{1,2}(st|nd|rd|th)?$/.test(x) ? parseInt(x, 10) : (ORDINALS[x] ?? UNITS[x] ?? NaN));
  const make = (m: number, d: number, used: number) => {
    if (!(d >= 1 && d <= 31)) return null;
    const said = /^20\d{2}$/.test(list[used] ?? "") ? used : ["de", "del", "of"].includes(list[used] ?? "") && /^20\d{2}$/.test(list[used + 1] ?? "") ? used + 1 : -1;
    const year = said >= 0 ? Number(list[said]) : now.getFullYear();
    let date = new Date(year, m, d);
    if (said < 0 && date < plus(now, -60)) date = new Date(year + 1, m, d);
    return { date, used: said >= 0 ? said + 1 : used };
  };
  if (month >= 0) return make(month, nth(w2), i + 2);
  const d = nth(w);
  if (!Number.isNaN(d)) {
    const of = ["de", "of"].includes(w2) ? 1 : 0;
    const m = MONTHS.findIndex((x) => x.includes(list[i + 1 + of] ?? ""));
    if (m >= 0) return make(m, d, i + 2 + of);
  }
  const slash = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(w);
  if (slash) return make(Number(slash[1]) - 1, Number(slash[2]), i + 1);
  return null;
}

/** A date at the end of the words ("call the supplier tomorrow at 3 pm"): the words before it, and the date. */
export function endDate(list: Word[], now = new Date()): { rest: Word[]; day: string; time?: string } | null {
  for (let from = Math.max(0, list.length - 9); from < list.length; from++) {
    const tail = list.slice(from).map((w) => w.n);
    const hit = readDate(tail, now);
    if (hit && hit.used === tail.length) return { rest: list.slice(0, from), day: hit.day, time: hit.time };
  }
  return null;
}
