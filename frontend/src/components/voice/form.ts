/**
 * Voice commands, part 3: a form is open. People name a box and say what goes in it, in any order
 * ("first name John", "put John in the first name", "phone is 305…"), name only the box and then the
 * value, or say just the value. Pure code: it reads the words and the names of the boxes.
 */
import { areaOf, cutParts, hasKind, isCountry, isRoad, isState, KINDS, kindOf, LONG, NEAR, ways, type FieldKind, type Part, isFirm } from "./fields";
import { alike, email, isMail, isoDay, isSmall, ordinal, plain, readDate, readDigits, readNumber, readTime, readYear, toWords, type Word } from "./words";

export type FieldType = "text" | "long" | "number" | "date" | "choice" | "check" | "radio";
export type Field = {
  label: string[];
  section?: string[];
  kind?: FieldKind;
  type: FieldType;
  empty: boolean;
  required?: boolean;
  /** A box for a month, not for a day. */ month?: boolean;
  options?: string[][];
  /** What is written in it now, for the box they are at. */ text?: string;
};
/** A box by its name, and the heading above it. */
export type Spot = { label: string[]; in?: string[] };
export type Form = {
  fields: Field[];
  last?: Spot | null;
  /** The box the person clicked or asked for: the next words go in there. `soft`: notes that were just written, and may go on. */
  chosen?: (Spot & { soft?: boolean }) | null;
  /** The box filled in last was that a moment ago: "10 12" and after a breath "2001". */ fresh?: boolean;
  /** Boxes for a date on a page without a form, like the period of a report. */ days?: Field[];
  /** The form is what they are busy with: a new record, or one the voice already wrote in. */
  busy: boolean;
};
export type FormCommand =
  | { do: "fill"; parts: Part[] }
  /** Go to a box and wait for its value. */
  | ({ do: "focus" } & Spot)
  /** Open the choices of a box: "the customer dropdown". Without a name: the box they are at. */
  | { do: "choices"; label?: string[]; in?: string[] }
  | { do: "step"; by: 1 | -1 }
  | ({ do: "empty" } & Spot)
  | { do: "check"; words: string[]; said: string; on: boolean; /** The row or part it stands in: "create" for invoices. */ in?: string[] }
  /** Change what is written in a box: "delete the last word", "replace Monday with Tuesday", "new line". Without a name: the box they are at. */
  | { do: "rewrite"; cut?: "letter" | "word" | "sentence"; n?: number; from?: Word[]; to?: Word[]; line?: boolean; label?: string[]; in?: string[] }
  /** Every box empty again. */
  | { do: "wipe" };

export const list = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const set = (text: string) => new Set(text.split(" "));
export const at = (words: Word[], i: number, phrase: string[]) => i >= 0 && i + phrase.length <= words.length && phrase.every((w, k) => words[i + k]!.n === w);
export const anyAt = (words: Word[], i: number, phrases: string[][]) => phrases.find((p) => at(words, i, p)) ?? null;

/** Said before the box or the value: "fill up", "ponle". */
export const WRITE = list(
  "append,also add,add also,and add,set,set the,change,put,put in,put down,fill in,fill up,fill out,fill,filling,feel in,feel up,feel out,feel,phil,type,type in,typing,enter,write,write in,write down,make,make the,update,said,said the,insert,input,add,add in,give,give it,keep,select,choose,pick,use,say,mark,place,my,now,then,next,and,so,also,record,note down,note," +
    "pon,ponle,ponlo,poner,pongale,ponga,poner en,cambia,cambiar,cambiale,cambie,escribe,escribir,escriba,llena,llenar,llene,rellena,rellenar,rellene,completa,completar,coloca,colocar,coloque,actualiza,agrega,agregale,agregue,agregar,anade,anadir,ingresa,ingresar,ingrese,introduce,introducir,mete,meter,selecciona,seleccionar,elige,elegir,escoge,usa,anota,apunta,que,luego,y,tambien,ahora,despues",
);
/** Between a box and its value. */
const JOINS = list(
  "should be,should say,is going to be,will be,has to be,must be,needs to be,is supposed to be,is called,is named,it is,is,are,to be,to,as,equals,equal to,with,goes,goes like,says,say,reads,would be,was,be," +
    "debe ser,debe decir,va a ser,tiene que ser,que sea,sea,seria,sera,se llama,es,son,a,como,con,igual a,que es,dice,que diga,que dice,esta,por",
);
const PLAIN_JOINS = list("should be,should say,is going to be,will be,has to be,must be,is,says,debe decir,va a ser,es,sera,dice,que diga");
/** Small words in front of a value. Not for notes and titles: those stay word for word. */
const ARTICLES = set("a an the el la los las un una his her their su for of de on in en number numero called named that que");
const BOX = set("field box blank campo casilla cuadro espacio recuadro input");
const INTO = list("in,into,inside,under,as,for,on,to,at,to be,is,goes in,goes into,goes to,goes under,en,como,para,a,al,de,es,va en,dentro de");
export const THE = set("the el la los las his her their its su this that el este esta");
const OWNER = set(
  "customer customers client clients lead contact person vendor company project task job deal supplier employee candidate cliente clientes prospecto contacto persona proveedor empresa proyecto tarea trabajo empleado candidato my his her their the",
);
const LINE = set("item items line article product another new articulo linea producto the el la");
const LOOSE = set("and y with con his her su the el la tambien also add put set then pon agrega luego is es to a please comma coma");
export const CLEAR = list("clear,clear out,empty,erase,delete,remove,take out,blank out,wipe,borra,borrar,vacia,vaciar,limpia,limpiar,quita,quitar,elimina,eliminar");
const GO = list(
  "choose,pick,choose from,pick from,elige,elegir,escoge,escoger,seleccionar,go to,go,go back to,jump to,move to,take me to,focus on,focus,click,click on,select,tap,tap on,open,ve a,ve al,ir a,ir al,vete a,vete al,vamos a,vamos al,pasa a,pasa al,haz clic en,selecciona,toca",
);
const STEP: Array<[1 | -1, string[][]]> = [
  [
    1,
    list(
      "next field,next box,next one,the next field,the next box,the next one,go to the next field,go to next field,go to the next box,go to the next one,move on,skip,skip it,skip this,skip that,skip this one,skip this field,skip that one,siguiente campo,el siguiente campo,siguiente casilla,la siguiente casilla,el siguiente,campo siguiente,ve al siguiente campo,ve al siguiente,pasa al siguiente,pasa al siguiente campo,salta,saltalo,salta este,salta esto,saltate esto,saltate este,omitir,omite esto",
    ),
  ],
  [
    -1,
    list(
      "previous field,previous box,previous one,the previous field,the previous one,last field,go to the previous field,go back a field,go back one field,campo anterior,el campo anterior,casilla anterior,la casilla anterior,ve al campo anterior,vuelve al campo anterior",
    ),
  ],
];
const NOT = set("no not isnt dont doesnt never without sin off nunca");
/** Said while thinking, never a value. */
export const CHAT = set("anyway anyways right alright actually basically please okay ok so well um uh and now then hmm oh wow great cool nice perfect bueno entonces pues ahora ay vale listo");
/** Talk between people, not a value. */
const TALK = set(
  "i im ill you youre he shes hes she we they it its what whats why who when where how yeah yep no yes hello hi hey thanks thank ok okay and but so because if maybe well sorry wait see look let lets do does did can could would should is are was were yo tu usted ella ellos nosotros que porque pero si hola gracias bueno pues mira oye como cuando donde quien vamos esta estan estoy tengo tiene",
);

/* ------------------------------------------------------------------ what every box may be called */

type Name = { w: string[]; field: Field | null; kind?: FieldKind; weak: boolean; half?: "first" | "last"; /** The very words of the label. */ exact?: boolean };
const same = (a: string[] | undefined, b: string[] | undefined) => (a ?? []).join(" ") === (b ?? []).join(" ");
export const isAt = (spot: Spot | null | undefined, f: Field) => Boolean(spot) && same(spot!.label, f.label) && same(spot!.in, f.section);
export const spot = (f: Field): Spot => ({ label: f.label, ...(f.section?.length ? { in: f.section } : {}) });

/** "What is it about?" as a label: people answer it in a sentence. */
const ANSWERS: Array<[RegExp, string[][]]> = [
  [/^(what is it about|topic|de que se trata)$/, list("it is about,its about,this is about,about,the topic is,se trata de,es sobre,sobre")],
  [/^(what is it for|para que es)$/, list("it is for,its for,this is for,es para,sirve para")],
  [/^(why|por que)$/, list("because,the reason is,the reason,porque,la razon es,la razon,el motivo es")],
  [/^(what is covered|que cubre)$/, list("it covers,this covers,covers,cubre")],
];
/** A label that asks something takes a sentence, also in a small box. */
const wordy = (name: Name) =>
  LONG.has(name.kind) ||
  name.field?.type === "long" ||
  (name.field?.type === "text" && /^(what|why|good|que|de|por|para)$/.test(name.field.label[0] ?? "") && name.field.label.length < 7);

/** "Called" goes with a new record: "a customer called…". On a form "call the supplier" is a task. */
const VERBAL = set("call called named llamado llamada llamados");

const PAYMENT = /^(payment (mode|method|type)|(modo|metodo|forma) de pago)$/;
const PAID = list("paid with,paid by,paid in,paid using,i paid with,pagado con,pagado en,pague con,pagamos con,pago con");

function namesOf(fields: Field[]): Name[] {
  const out: Name[] = [];
  const add = (w: string[], field: Field | null, weak = false, kind = field?.kind) => {
    if (w.length && w.length < 7) out.push({ w, field, weak, kind });
  };
  const boxes = fields.filter((f) => f.type !== "radio");
  const companyChoice = fields.find((f) => f.type === "radio" && kindOf(f.label.join(" ")) === "company");
  for (const f of boxes) if (f.label.length && f.label.length < 15) out.push({ w: f.label, field: f, kind: f.kind, weak: false, exact: true });
  for (const kind of Object.keys(KINDS) as FieldKind[]) {
    const said = KINDS[kind].filter((k) => !VERBAL.has(k)).map((k) => k.split(" "));
    // "Name" where first and last name are apart: hands.ts divides it.
    if (kind === "name" && !boxes.some((f) => f.kind === "name") && boxes.some((f) => f.kind === "first") && boxes.some((f) => f.kind === "last")) {
      for (const w of said) add(w, null, false, "name");
      continue;
    }
    // The company's box shows only after choosing "company".
    if (kind === "company" && companyChoice && !boxes.some((f) => f.kind === "company")) {
      for (const w of said) add(w, companyChoice, false, "company");
      continue;
    }
    const known = (NEAR[kind] ?? [kind]).find((k) => boxes.some((f) => f.kind === k));
    const near = known ? [] : boxes.filter((f) => hasKind(f.label.join(" "), kind));
    // "Notes for the vendor" are notes.
    const mine = known ? boxes.filter((f) => f.kind === known) : near.some((f) => !f.kind) ? near.filter((f) => !f.kind) : near;
    for (const f of mine) {
      for (const w of said) add(w, f, !known, f.kind ?? kind);
      if (kind === "customer") for (const w of list("customer name,client name,nombre del cliente,name of the customer")) add(w, f, !known);
      // "Billing city", "ciudad de facturación"
      for (const area of areaOf(f.section))
        for (const w of said) {
          const a = area.split(" ");
          for (const both of [
            [...a, ...w],
            [...w, ...a],
            [...w, "de", ...a],
            [...w, "of", ...a],
            [...w, "for", ...a],
            [...w, "para", ...a],
          ])
            add(both, f);
        }
    }
  }
  // "First name" and "last name", where one box takes the whole name.
  const whole = boxes.find((f) => f.kind === "name");
  if (whole && !boxes.some((f) => f.kind === "first" || f.kind === "last"))
    for (const half of ["first", "last"] as const) for (const k of KINDS[half]) out.push({ w: k.split(" "), field: whole, kind: "name", weak: false, half });
  // "Payment method" for "Payment mode", "etapa" for "Stage": the same box in other words, where no box has that name itself.
  for (const f of boxes) for (const w of ways(f.label)) if (!out.some((x) => same(x.w, w))) add(w, f, true);
  // "It is about the roof leak"
  for (const f of boxes) for (const [is, said] of ANSWERS) if (is.test(f.label.join(" "))) for (const w of said) add(w, f, true);
  // "Paid with cash", "pagado con tarjeta"
  for (const f of boxes) if (f.type === "choice" && PAYMENT.test(f.label.join(" "))) for (const w of PAID) add(w, f, true);
  // "Close date" for "Expected close date": a part of the label that no other box has.
  const all = boxes.map((f) => ` ${f.label.join(" ")} `);
  boxes.forEach((f) => {
    for (let from = 0; from < f.label.length; from++)
      for (let to = from + 1; to <= f.label.length; to++) {
        if (to - from === f.label.length || (from > 0 && to < f.label.length)) continue;
        const w = f.label.slice(from, to);
        const text = w.join(" ");
        if (isSmall(w[0]!) || isSmall(w.at(-1)!) || text.length < 4 || /^\d+$/.test(text) || all.filter((l) => l.includes(` ${text} `)).length > 1) continue;
        if (!out.some((x) => same(x.w, w))) add(w, f, true);
      }
  });
  return out;
}

/* ------------------------------------------------------------------ finding them in the sentence */

type Hit = { name: Name; from: number; to: number; joined: boolean };

/** Does what comes next look like something for this box? */
function follows(hit: Name, next: Word[]): boolean {
  const n = next.map((w) => w.n);
  if (!n.length) return false;
  if (JOINS.some((j) => j[0] !== "a" && at(next, 0, j))) return true;
  const type = hit.field?.type;
  switch (hit.kind) {
    case "phone":
    case "zip":
    case "quantity":
    case "amount":
      return /^[+$#(]?\d/.test(n[0]!) || readNumber(n) !== null || readDigits(n.slice(0, 1)).length > 0;
    case "email":
      return n.slice(0, 7).some((w) => /@|^(at|arroba)$/.test(w)) || isMail(n.slice(0, 9).join(" "));
    case "state":
      return isState(n) > 0;
    case "country":
      return isCountry(n) > 0;
    case "website":
      return n.slice(0, 5).some((w) => /\.|^(dot|punto)$/.test(w));
  }
  if (type === "date" || ["date", "due", "start", "end"].includes(hit.kind ?? "")) return readDate(n, undefined, true) !== null || readTime(n) !== null;
  if (type === "number") return readNumber(n) !== null;
  if (type === "choice") return n.length <= 5;
  return true;
}
const VERBAL_NAME = /^(que )?se llama$|^(named|called)$/;
const FIRM = /\b(roofing|construction|services?|solutions|group|inc|llc|corp|company|enterprises|builders|contractors?|construccion|servicios|empresa)\b/;

function findHit(words: Word[], i: number, names: Name[], form: Form, now: Hit | null, fresh: boolean): Hit | null {
  let best: { hit: Hit; score: number } | null = null;
  for (const name of names) {
    const fits = (from: number) => name.w.length <= words.length - from && name.w.every((x, k) => words[from + k]!.n === x || (x.length > 5 && alike(words[from + k]!.n, x) >= 0.95));
    // "Customer phone" on a form that only says "Phone".
    const own = fits(i);
    // "Change the customer to Helios" does not mean the box "To".
    const owned = !own && OWNER.has(words[i]!.n) && fits(i + 1) && !(name.w.length === 1 && /^(to|a|is|para)$/.test(name.w[0]!));
    if (!own && !owned) continue;
    // "La empresa se llama…": the company, when that is a box itself.
    if (owned && VERBAL_NAME.test(name.w.join(" ")) && names.some((x) => x.w.length === 1 && x.w[0] === words[i]!.n)) continue;
    let to = i + name.w.length + (owned ? 1 : 0);
    // "Nombre del cliente", "phone of the customer"
    const of = words[to];
    if (of && ["of", "de", "del"].includes(of.n)) {
      const k = THE.has(words[to + 1]?.n ?? "") ? to + 2 : to + 1;
      if (OWNER.has(words[k]?.n ?? "") && words[k]!.n !== "the" && words.length > k + 1) to = k + 1;
    }
    while (BOX.has(words[to]?.n ?? "") || (["number", "numero"].includes(words[to]?.n ?? "") && name.kind === "phone")) to++;
    const f = name.field;
    const here = (s?: Spot | null) => Boolean(s?.in && f?.section && same(s.in, f.section));
    const score =
      (name.w.length + (owned ? 1 : 0)) * 10 -
      (owned ? 5 : 0) -
      (name.weak ? 3 : 0) +
      // What stands on the screen goes before what it may mean: "Customer name" is not the box "Customer".
      (name.exact ? 6 : 0) +
      (f?.kind === "customer" && f.type === "choice" && f.empty ? 4 : 0) +
      ((now ? now.name.field && f && same(now.name.field.section, f.section) && areaOf(f.section).length : here(form.last)) ? 2 : 0) +
      (f && areaOf(f.section).length ? 0 : 1) +
      (f?.empty === false ? 0 : 0.5) -
      (f ? form.fields.indexOf(f) * 0.002 : 0);
    if (!best || score > best.score) best = { hit: { name, from: i, to, joined: false }, score };
  }
  if (!best) return null;
  const { hit } = best;
  const next = words.slice(hit.to);
  hit.joined = JOINS.some((j) => j[0] !== "a" && at(next, 0, j)) || BOX.has(words[hit.to - 1]!.n);
  // At the start of the words it can only be a box. A part of a label is not enough there: "expected…"
  if (i === 0) return hit;
  const long = hit.to - hit.from > 1 && !hit.name.weak;
  const kind = now?.name.kind;
  const type = now?.name.field?.type;
  if (now && fresh) return null;
  // "45 City View Drive"
  if (now && kind === "address" && !hit.joined && !long && hit.name.kind === "city" && next.slice(1, 4).some((w) => isRoad(w.n))) return null;
  if (now && kind === "address") return hit.name.kind === "address" && !long ? null : long || hit.joined || follows(hit.name, next) ? hit : null;
  if (now && (type === "long" || LONG.has(kind) || wordy(now.name)))
    return hit.joined && next.length > 1 && !["name", "title"].includes(hit.name.kind ?? "")
      ? hit
      : long && follows(hit.name, next)
        ? hit
        : ["phone", "email", "amount", "zip", "quantity"].includes(hit.name.kind ?? "") && follows(hit.name, next)
          ? hit
          : hit.name.field?.type === "choice" && ["priority", "status", "category"].includes(hit.name.kind ?? "") && next.length > 0 && next.length <= 2
            ? hit
            : null;
  if (now) {
    // "Twin City Roofing" is a name.
    if (["company", "name", "customer"].includes(kind ?? "") && !hit.joined && !long && FIRM.test(next.map((w) => w.n).join(" "))) return null;
    return long || hit.joined || follows(hit.name, next) ? hit : null;
  }
  // "Twin City Roofing" and "123 Main Street Miami" are values, no box was named.
  if (!hit.joined && !long && next.length && (FIRM.test(next.map((w) => w.n).join(" ")) || (hit.name.kind === "address" && isRoad(words[i]!.n) && words.slice(0, i).some((w) => /^\d/.test(w.n)))))
    return null;
  // Words before the first box: "put John in the first name", "John Smith phone 305…", "high priority".
  if (intoAt(words, i) !== null) return hit;
  if (!next.length) return hit.name.field && ["choice", "number"].includes(hit.name.field.type) && i <= 3 ? hit : null;
  return long || hit.joined || (follows(hit.name, next) && !hit.name.weak) ? hit : null;
}

/** "…in the" right before position i: where the value ends. Null when there is no such word. */
function intoAt(words: Word[], i: number): number | null {
  let to = i;
  while (to > 0 && THE.has(words[to - 1]!.n)) to--;
  for (const p of INTO) {
    const from = to - p.length;
    if (from < 1 || !at(words, from, p)) continue;
    // "John is the first name", but not "the name is first name…"
    if (["is", "es"].includes(p[0]!) && to === i) continue;
    return from;
  }
  return null;
}

const trimEnds = (words: Word[]) => {
  let out = words;
  while (out.length > 1 && LOOSE.has(out.at(-1)!.n) && !/^\p{Lu}{2}$/u.test(out.at(-1)!.o)) out = out.slice(0, -1);
  return out;
};

function valueOf(hit: Hit, words: Word[], verb: boolean): Word[] {
  let out = words;
  const long = wordy(hit.name);
  const joins = long && !verb ? PLAIN_JOINS : JOINS;
  for (;;) {
    const j = anyAt(out, 0, joins);
    if (!j || out.length <= j.length) break;
    out = out.slice(j.length);
  }
  if (!long && hit.name.kind !== "state" && hit.name.field?.type !== "date")
    while (out.length > 1 && ARTICLES.has(out[0]!.n) && !(hit.name.field?.type === "choice" && /^(in|on|en)$/.test(out[0]!.n))) out = out.slice(1);
  return trimEnds(out);
}

/* ------------------------------------------------------------------ the sentence */

/** Letters one by one: "J O H N" → "John". */
function spelled(words: Word[]): Word[] {
  const out: Word[] = [];
  for (let i = 0; i < words.length;) {
    let to = i;
    while (to < words.length && /^\p{L}$/u.test(words[to]!.o)) to++;
    if (to - i < 3) {
      out.push(words[i++]!);
      continue;
    }
    const o = words
      .slice(i, to)
      .map((w) => w.o)
      .join("");
    out.push(...toWords(o.charAt(0).toUpperCase() + o.slice(1).toLowerCase()));
    i = to;
  }
  return out;
}

/** What browsers write for "write", "put", "fill"… Only in front of the name of a box. */
const ALMOST = list(
  "right,rite,ride,white,wright,import,imput,in put,and put,tight,tie,tide,hype,field,fields,filled,fell,bill,fillet,fill it,sit,said it,sent,sat,pull,foot,but,center,inter,into,enters,entered,and enter,entering,escribi,escribo,escriben,describe,puso,pongo,pone,pones,ponen,bon,yena,llano,lleno,and,ok,okay,anyway,so,well,then,now,y,bueno,entonces",
);
/** And for the boxes themselves. */
const HEARD: Array<[FieldKind, string, string[][]]> = (
  [
    [
      "first",
      "first name",
      "person name,personal name,persons name,personal names,first names,fast name,force name,forced name,purse name,burst name,worst name,thirst name,verse name,first aim,first main,first day,four name,for name,for his name,fist name,frist name,firs name,fur name,press name,post name,furst name,forest name,birth name,1st name,primer hombre,primero nombre",
    ],
    [
      "last",
      "last name",
      "lost name,past name,class name,glass name,blast name,lust name,last names,last aim,last main,last day,let name,list name,lots name,less name,laugh name,las name,la name,lasting,last night,a pellido,ha pedido,al pedido,pedido,apellida,a pedido,el pedido,apellidos es,app ellido",
    ],
    ["name", "name", "names,hombre,un hombre,nombra,hombres"],
    ["phone", "phone", "fun,foam,fone,phones,bone,vone,found,fun number,film number,on number,phone numbers,funny number,home number,telefonos,telefonico,tele fono,television"],
    ["email", "email", "in male,e male,he mail,imail,a mail,emails,e-mails,email is is,gmail,male,mailing,corre,correr,correos,coreo,corro,correa,correo es es"],
    ["city", "city", "sitting,cd,seedy,cities,cited,silly,cuidad,ciudades,cuidado,siudad"],
    ["state", "state", "stayed,states,estate,steak,steaks,estados,esta do"],
    ["zip", "zip code", "sip code,zip coat,zip cold,zipcode,zip cord,chip code,ship code,zip go,zip codes,sipcode,codigo postales,zip quote,cheap code"],
    ["address", "address", "a dress,addresses,at dress,and dress,dress,adress,undress,ad dress,direcciones,direccion es es,correccion"],
    ["company", "company", "companies,accompany,come any,compania es es,companion"],
    ["amount", "amount", "a mount,mount,amounts,among,a month,montos,monta,mounts"],
    ["title", "subject", "subjects,object,sub ject,asuntos,a sunto,asusto"],
    ["due", "due date", "do date,dew date,do day,due day,due dates,dude eight,do that date,duty,jew date,to date"],
    ["quantity", "quantity", "quantities,quality,cantidades"],
    ["description", "description", "descriptions,prescription,the scription,descripciones,subscription"],
    ["customer", "customer", "costumer,costume,consumer,custom her,clientes,cliente es es"],
  ] as Array<[FieldKind, string, string]>
).map(([kind, say, from]) => [kind, say, list(from)]);

/** "Right last name is…" → "last name is…", "person name is…" → "first name is…". The same words when they are fine. */
function asBoxes(words: Word[], names: Name[]): Word[] {
  const box = (from: number) => names.some((x) => !x.weak && x.w.length <= words.length - from && at(words, from, x.w));
  if (box(0)) return words;
  const start = (from: number) => (THE.has(words[from]?.n ?? "") ? from + 1 : from);
  const verb = anyAt(words, 0, ALMOST);
  if (verb && words.length > verb.length + 1 && box(start(verb.length))) return words.slice(start(verb.length));
  for (const from of verb ? [0, start(verb.length)] : [0]) {
    const rest = words.slice(from);
    for (const [kind, say, heard] of HEARD) {
      if (!names.some((x) => x.kind === kind && (x.field?.kind === kind || kind === "name"))) continue;
      const p = anyAt(rest, 0, heard);
      if (!p || names.some((x) => x.w.join(" ") === p.join(" "))) continue;
      // A single word may also be a value: "is" or the like must follow.
      const next = rest.slice(p.length);
      if (p.length === 1 && !JOINS.some((j) => j[0] !== "a" && at(next, 0, j)) && !(["phone", "zip", "amount", "quantity"].includes(kind) && /^[+$]?\d/.test(next[0]?.n ?? ""))) continue;
      if (!next.length) continue;
      return [...toWords(say), ...next];
    }
  }
  return words;
}

/** "Item one quantity", "the second item's rate" → "item 1 quantity", "item 2 rate". */
function numbered(words: Word[]): Word[] {
  const out = [...words];
  for (let i = 0; i < out.length - 1; i++) {
    const [a, b] = [out[i]!, out[i + 1]!];
    const thing = /^(item|line|articulo|linea|renglon)s?$/;
    const nth = thing.test(a.n) && !/^\d+$/.test(b.n) ? (readNumber([b.n])?.value ?? ordinal(b.n)) : thing.test(b.n) ? ordinal(a.n) : null;
    if (!nth || nth < 1 || nth > 30 || (thing.test(b.n) && i > 2)) continue;
    const named = (thing.test(a.n) ? a : b).n.replace(/s$/, "");
    out.splice(i, 2, { o: named, n: named }, { o: String(nth), n: String(nth) });
  }
  return out;
}

const AGAIN =
  /^(open|show|open up|expand|click|click on|abre|abrir|muestra|abrela|abrelo)( it| that| this| the list| the options| the menu| la lista| las opciones| eso| esto)?( again| once more| otra vez| de nuevo)?$/;
const EMPTY_IT =
  /^(clear|empty|erase|blank|wipe|clean|limpia|limpialo|limpiala|vacia|vacialo|vaciala|borra)( it| that| this| it out| that one| this one| the box| the field| eso| esto| el campo| la casilla)?$/;

const ITEM = /^(item|line|articulo|linea|renglon)$/;
const startsOf = (words: Word[]) => words.flatMap((w, i) => (ITEM.test(w.n) && /^\d+$/.test(words[i + 1]?.n ?? "") ? [i] : []));
/** The same for a form that is still to be opened: "…item 1 shingles quantity 20 price 45". */
export function itemsOf(words: Word[]): { rest: Word[]; parts: Part[] } {
  const list = numbered(words);
  const at0 = startsOf(list);
  const parts = at0.flatMap((from, k) => {
    const cut = cutParts(trimEnds(dropAnd(list.slice(from + 2, at0[k + 1]))), [], true, true);
    return [...(cut.lead.length ? [{ label: ["description"], kind: "description" as const, value: cut.lead }] : []), ...cut.parts].map((p) => ({ ...p, in: ["item", list[from + 1]!.n] }));
  });
  return { rest: parts.length ? trimEnds(list.slice(0, at0[0])) : words, parts };
}
/** "Item 1 roof repair price 500 item 2 gutters price 300": every line of an invoice by itself, also one that is not there yet. */
function readItems(words: Word[], form: Form): Part[] | null {
  const rows = form.fields.filter((f) => f.section?.length === 2 && ITEM.test(f.section[0]!) && /^\d+$/.test(f.section[1]!));
  if (!rows.length) return null;
  const [thing] = rows[0]!.section!;
  const last = Math.max(...rows.map((f) => Number(f.section![1])));
  let list = words;
  let at0 = startsOf(list);
  if (!at0.length) return null;
  const first = at0[0] === 0;
  // "The price of item 2 is 300"
  if (!first) {
    if (at0.length > 1) return null;
    const i = at0[0]!;
    let before = list.slice(0, i);
    while (before.length && isSmall(before.at(-1)!.n)) before = before.slice(0, -1);
    list = [...list.slice(i, i + 2), ...before, ...list.slice(i + 2)];
    at0 = [0];
  }
  const parts: Part[] = [];
  for (const [k, from] of at0.entries()) {
    const nth = Number(list[from + 1]!.n);
    const there = nth <= last;
    const own = rows.filter((f) => f.section![1] === String(there ? nth : last)).map((f): Field => ({ ...f, section: undefined, empty: there ? f.empty : true }));
    let rest = trimEnds(dropAnd(list.slice(from + 2, at0[k + 1])));
    if (!rest.length || !own.length) return null;
    const sub: Form = { fields: own, busy: true, last: null, chosen: null };
    const names = namesOf(own);
    // "Item 2 gutters…": what it is comes first.
    const text = own.find((f) => f.kind === "description" && f.type === "text");
    if (first && text && !findHit(rest, 0, names, sub, null, true) && !/^[$\d]/.test(rest[0]!.n)) rest = [...toWords(text.label.join(" ")), ...rest];
    const r = readForm(rest, sub, false);
    if (r?.command.do !== "fill" || (r.lead && !first)) return null;
    parts.push(...r.command.parts.map((p) => ({ ...p, in: [thing!, String(nth)] })));
  }
  return parts;
}

/** `lead`: words came before the first box, "John Smith phone…". */
export type Reading = { command: FormCommand; sure: boolean; lead?: boolean };
/** What the words mean for the open form. Null when they are not about it. `loose`: also without a value ("phone"). */
export function readForm(raw: Word[], form: Form, loose = true): Reading | null {
  const { fields } = form;
  if (!fields.length || !raw.length) return null;
  const step = STEP.find(([, all]) => all.some((p) => p.length === raw.length && at(raw, 0, p)));
  if (step) return { command: { do: "step", by: step[0] }, sure: true };
  const names = namesOf(fields);

  // "Clear it": the box they were at.
  const text = raw.map((w) => w.n).join(" ");
  const near = fields.find((f) => isAt(form.chosen ?? form.last, f));
  if (near && form.busy && EMPTY_IT.test(text)) return { command: { do: "empty", ...spot(near) }, sure: true };

  /** The whole name of a box starts here: "add an item from the catalogue", "the customer pays". */
  const whole = (list: Word[]) => names.some((x) => x.exact && x.w.length > 1 && at(list, 0, x.w));
  const clear = whole(raw) ? null : anyAt(raw, 0, CLEAR);
  if (clear) {
    let rest = raw.slice(clear.length);
    while (rest.length > 1 && THE.has(rest[0]!.n) && !whole(rest)) rest = rest.slice(1);
    const hit = rest.length ? findHit(rest, 0, names, form, null, true) : null;
    if (hit?.name.field && hit.to === rest.length && !hit.name.weak) return { command: { do: "empty", ...spot(hit.name.field) }, sure: true };
    // "Clear the city", on a form without one. "Delete the customer" is about the record.
    const kind = form.busy && /^(clear|empty|blank|wipe|vacia|vaciar|limpia|limpiar|borra)$/.test(clear[0]!) ? kindOf(rest.map((w) => w.n).join(" ")) : undefined;
    if (kind && !names.some((x) => x.kind === kind)) return { command: { do: "empty", label: rest.map((w) => w.n) }, sure: true };
    return null;
  }

  // The whole name of a box, also when it starts like a command: "add an item from the catalogue".
  const own = raw.length > 2 ? fields.find((f) => f.type !== "radio" && f.type !== "check" && f.label.length === raw.length && at(raw, 0, f.label)) : undefined;
  if (own) return { command: { do: "focus", ...spot(own) }, sure: true };

  let words = numbered(spelled(raw));
  let verb = false;
  /** "Add the crew is late to the notes": to what stands there already. */
  let more = false;
  for (;;) {
    const w = whole(words) ? null : anyAt(words, 0, WRITE);
    if (!w || w.length >= words.length) break;
    if (/^(add|append|agrega|agregale|agregar|anade|anadir)$/.test(w[0]!)) more = true;
    // "Note" and "type" can be a box themselves: "note call him first", "type is repair".
    const box = w.length === 1 && names.some((x) => x.w.length === 1 && x.w[0] === w[0]);
    if (box && (w[0] === "note" || JOINS.some((j) => at(words, 1, j)))) break;
    words = words.slice(w.length);
    verb = true;
  }
  words = asBoxes(words, names);
  while (words.length > 1 && THE.has(words[0]!.n) && !whole(words)) words = words.slice(1);
  words = asBoxes(words, names);
  const partFor = (hit: Hit, value: Word[]): Part => ({ ...partOf(hit, value), ...(more && hit.name.field?.type === "long" ? { more } : {}) });
  // "El campo teléfono"
  if (words.length > 1 && BOX.has(words[0]!.n)) words = words.slice(/^(de|del|for|of)$/.test(words[1]!.n) && words.length > 2 ? 2 : 1);

  const items = readItems(words, form);
  if (items) return { command: { do: "fill", parts: items }, sure: true };

  // "In the name field write John"
  const inside = whole(words) ? null : anyAt(words, 0, list("in,into,for,on,under,en,para"));
  if (inside && words.length > 2) {
    let rest = words.slice(1);
    while (rest.length > 1 && THE.has(rest[0]!.n)) rest = rest.slice(1);
    const hit = findHit(rest, 0, names, form, null, true);
    if (hit && hit.to < rest.length) {
      const w = anyAt(rest, hit.to, WRITE);
      const value = valueOf(hit, rest.slice(hit.to + (w?.length ?? 0)), true);
      if (value.length) return { command: { do: "fill", parts: [partFor(hit, value)] }, sure: true };
    }
  }

  const hits: Hit[] = [];
  for (let i = 0; i < words.length;) {
    const now = hits.at(-1) ?? null;
    const hit = findHit(words, i, names, form, now, now !== null && !valueOf(now, words.slice(now.to, i), verb).length);
    if (hit) {
      hits.push(hit);
      i = hit.to;
    } else i++;
  }

  if (hits.length) {
    const first = hits[0]!;
    // "Make it a company", "this is a business"
    if (hits.length === 1 && first.from > 0 && first.to === words.length) {
      const choice = yesNo(words, form);
      if (choice) return choice;
    }
    // The value first: "John in the first name and Smith in the last name", "high priority".
    const before = hits.map((h, k) => ({ h, from: k ? hits[k - 1]!.to : 0, into: intoAt(words, h.from) }));
    if (first.from > 0 && hits.at(-1)!.to === words.length && before.every((b) => b.into !== null && b.into > b.from)) {
      const parts = before.map((b) => partFor(b.h, trimEnds(dropAnd(words.slice(b.from, b.into!)))));
      if (parts.every((p) => p.value.length)) return { command: { do: "fill", parts }, sure: true };
    }
    if (first.from > 0 && hits.length === 1 && first.to === words.length) {
      const value = trimEnds(words.slice(0, first.from));
      return { command: { do: "fill", parts: [partFor(first, value)] }, sure: value.length <= 3 };
    }
    // The box first.
    // "The email is…": the value comes in a moment.
    const waits = hits.length === 1 && first.from === 0 && JOINS.some((j) => j.length === words.length - first.to && at(words, first.to, j));
    const parts = waits ? [] : hits.map((h, k) => partFor(h, valueOf(h, words.slice(h.to, hits[k + 1]?.from ?? words.length), verb))).filter((p) => p.value.length);
    if (parts.length) {
      let lead = trimEnds(words.slice(0, first.from));
      while (lead.length > 1 && OWNER.has(lead[0]!.n)) lead = lead.slice(1);
      // "Item description…", "line quantity…"
      if (lead.every((w) => LINE.has(w.n) || TALK.has(w.n) || CHAT.has(w.n))) lead = [];
      // "Personal name is Oscar": one word in front of a name is a misheard one, and no value.
      if (lead.length === 1 && hits.length === 1 && ["name", "first", "last"].includes(first.name.kind ?? "")) lead = [];
      const loner = lead.length && !lead.every((w) => isSmall(w.n) || OWNER.has(w.n) || TALK.has(w.n) || w.n === "new") ? bareValue(lead, { ...form, chosen: null, busy: true }, () => false) : null;
      const sure = !lead.length || loner !== null || lead.length <= 2;
      return { command: { do: "fill", parts: [...(loner ?? []), ...parts] }, sure, lead: lead.length > 0 };
    }
    // Only the box: go there, and wait for what goes in.
    if (first.from === 0 && (first.to === words.length || waits) && loose && first.name.field) {
      const f = first.name.field;
      if (f.type === "radio" || f.type === "check") return { command: { do: "check", words: f.label, said: f.label.join(" "), on: true }, sure: true };
      // Without "go to" or "field" it must be the exact name: "projects" is a page.
      const exact = first.name.w.every((w, k) => words[first.from + k]?.n === w) && !first.name.weak;
      if (exact || verb || waits || BOX.has(words.at(-1)!.n)) return { command: { do: "focus", ...spot(f) }, sure: true };
    }
  }
  return yesNo(words, form);
}

const dropAnd = (words: Word[]) => (words.length > 1 && ["and", "y", "then", "luego", "also", "tambien"].includes(words[0]!.n) ? words.slice(1) : words);
const partOf = (hit: Hit, value: Word[]): Part =>
  hit.name.field && hit.name.field.type !== "radio"
    ? {
        label: hit.name.field.label,
        kind: hit.name.field.kind ?? hit.name.kind,
        value,
        ...(hit.name.field.section?.length ? { in: hit.name.field.section } : {}),
        ...(hit.name.half ? { half: hit.name.half } : {}),
      }
    : { label: hit.name.w, kind: hit.name.kind, value };

/** The sentence starts with the full name of a box, also when that looks like a command: "open till Monday", "pay they ask for 25". */
export const startsWithBox = (words: Word[], form: Form) => namesOf(form.fields).some((x) => !x.weak && x.w.length > 1 && x.w.length < words.length && at(words, 0, x.w));

/** "Go to the phone field": only the box counts, a page may have the same name. */
export function readGoTo(raw: Word[], form: Form): FormCommand | null {
  const go = anyAt(raw, 0, GO);
  let rest = go ? raw.slice(go.length) : [];
  while (rest.length > 1 && (THE.has(rest[0]!.n) || /^(a|an|un|una)$/.test(rest[0]!.n))) rest = rest.slice(1);
  if (!rest.length) return null;
  const lead = rest.length > 1 && BOX.has(rest[0]!.n);
  if (lead) rest = rest.slice(/^(de|del|for|of)$/.test(rest[1]!.n) && rest.length > 2 ? 2 : 1);
  const named = lead || BOX.has(rest.at(-1)!.n);
  const hit = findHit(rest, 0, namesOf(form.fields), form, null, true);
  return hit?.name.field && hit.to === rest.length && (named || (!hit.name.weak && hit.name.w.every((w, i) => rest[i]!.n === w))) && hit.name.field.type !== "radio"
    ? { do: "focus", ...spot(hit.name.field) }
    : null;
}

const OPENS = list(
  "open,open up,click,click on,press,press on,tap,tap on,hit,select,choose,pick,show,show me,expand,pull down,pull up,bring up,see,view,go to,go,use,check,display,give me,look at,drop,put,abre,abrir,abreme,abra,haz clic en,haz clic,haz click en,dale clic a,dale clic en,dale click a,clic en,click en,da clic en,muestra,muestrame,mostrar,ensename,despliega,desplegar,desplegame,selecciona,seleccionar,ver,ve a,ve al,toca,presiona,dale a,baja,elige,escoge,dame",
);
/** What people and browsers make of "dropdown". */
const DROPS = list(
  "drop down list,drop down menu,drop down box,dropdown list,dropdown menu,dropdown box,drop down,drop downs,dropdown,dropdowns,drop-down,drop-downs,dropbox,drop box,drop town,drop don,drop dawn,dropped down,drop it down,drop,drops,dropping,select box,selection box,combo box,combobox,list box,picker,selector,menu desplegable,lista desplegable,caja desplegable,desplegable,desplegables,list of options,option list,lista de opciones",
);
const SOFT = list("list,options,choices,menu,lista,opciones");
const OF = set("for of de del para on in from at en");

/** "Open the customer dropdown", "abre la lista de clientes": show what can be chosen there. */
export function readChoices(raw: Word[], form: Form | null): FormCommand | null {
  const the = (words: Word[]) => {
    let out = words;
    while (out.length > 1 && (THE.has(out[0]!.n) || out[0]!.n === "a")) out = out.slice(1);
    return out;
  };
  const whole = (p: string[]) => p.length === raw.length && at(raw, 0, p);
  if (DROPS.some((p) => (p[0] !== "drop" || p.length > 1 ? whole(p) : false))) return { do: "choices" };
  // "Open it again": the box they were at.
  const now = form?.busy ? form.fields.find((f) => isAt(form.chosen ?? form.last, f)) : undefined;
  if (now?.type === "choice" && AGAIN.test(raw.map((w) => w.n).join(" "))) return { do: "choices", ...spot(now) };
  const go = anyAt(raw, 0, OPENS);
  const rest = the(raw.slice(go?.length ?? 0));
  if (!rest.length || rest.length > 7) return null;
  let name: Word[] | null = null;
  let hard = false;
  for (const [all, sure] of [
    [DROPS, true],
    [SOFT, false],
  ] as const) {
    const last = all.find((p) => at(rest, rest.length - p.length, p));
    const first = all.find((p) => at(rest, 0, p));
    if (last) name = rest.slice(0, rest.length - last.length);
    else if (first && OF.has(rest[first.length]?.n ?? "")) name = the(rest.slice(first.length + 1));
    if (name) {
      hard = sure;
      break;
    }
  }
  if (!name) return null;
  if (!name.length) return hard || (form?.busy && go) ? { do: "choices" } : null;
  const hit = form?.fields.length ? findHit(name, 0, namesOf(form.fields), form, null, true) : null;
  const f = hit?.name.field && hit.to === name.length ? hit.name.field : null;
  if (f && f.type === "choice" && (hard || (form!.busy && f.empty))) return { do: "choices", ...spot(f) };
  if (f && hard && f.type !== "radio") return { do: "focus", ...spot(f) };
  // No search for a customer named "dropdown".
  return hard && (go || form?.busy) && name.length <= 4 ? { do: "choices", label: name.map((w) => w.n) } : null;
}

/** "It's a company", "make it public", "not billable". */
function yesNo(words: Word[], form: Form): Reading | null {
  let rest = words;
  const lead = anyAt(
    rest,
    0,
    list(
      "it is not,it is,its not,its,this is,this one is,they are,hes,shes,he is,she is,customer is,client is,it as,it,is,as,no es,es,este es,esta es,hazlo,hazla,que sea,sea,lo como,como,el cliente es,ella es,el es,son",
    ),
  );
  if (lead && lead.length < rest.length) rest = rest.slice(lead.length);
  const no = (lead?.some((w) => NOT.has(w)) ?? false) || NOT.has(rest[0]?.n ?? "");
  while (rest.length > 1 && (ARTICLES.has(rest[0]!.n) || NOT.has(rest[0]!.n) || rest[0]!.n === "to")) rest = rest.slice(1);
  if (!rest.length || rest.length > 5) return null;
  const said = rest.map((w) => w.n);
  for (const f of form.fields) {
    if (f.type !== "check" && f.type !== "radio") continue;
    const label = f.label.filter((w) => !isSmall(w)).join(" ");
    if (!ways(said).some((w) => w.filter((x) => !isSmall(x)).join(" ") === label)) continue;
    if (f.type === "radio" && no) continue;
    return { command: { do: "check", words: f.label, said: f.label.join(" "), on: !no }, sure: true };
  }
  return null;
}

/* ------------------------------------------------------------------ what this form does not have, and what it still needs */

/** Free text has a place in every form, and a name is often said without its box. */
const ANYWHERE = new Set<FieldKind>(["name", "title", "notes", "description", "tags", "location"]);
/** "City Tampa", "email is info@…", where the form has no such box. Only when it is clearly a box and what goes in. */
export function notHere(raw: Word[], form: Form): FormCommand | null {
  if (!form.busy || raw.length < 2 || raw.length > 12) return null;
  let words = raw;
  const verb = anyAt(words, 0, WRITE);
  if (verb && verb.length < words.length) words = words.slice(verb.length);
  while (words.length > 1 && THE.has(words[0]!.n)) words = words.slice(1);
  for (const size of [3, 2, 1]) {
    const label = words.slice(0, size).map((w) => w.n);
    const kind = label.length === size ? kindOf(label.join(" ")) : undefined;
    if (!kind || ANYWHERE.has(kind)) continue;
    if (namesOf(form.fields).some((x) => x.kind === kind)) return null;
    let value = words.slice(size);
    const join = anyAt(value, 0, JOINS);
    if (join) value = value.slice(join.length);
    if (!value.length || TALK.has(value[0]!.n)) return null;
    const n = value.map((w) => w.n);
    const fits =
      kind === "phone"
        ? readDigits(n).length >= 7
        : kind === "email"
          ? isMail(value.map((w) => w.o).join(" "))
          : kind === "zip"
            ? /^\d{5}$/.test(n[0]!)
            : kind === "state"
              ? isState(n) === n.length
              : ["amount", "quantity"].includes(kind)
                ? readNumber(n) !== null
                : ["date", "due", "start", "end"].includes(kind)
                  ? readDate(n, undefined, true) !== null
                  : Boolean(join) || (["priority", "status"].includes(kind) && value.length <= 2) || (value.length <= 4 && /^\p{Lu}/u.test(value[0]!.o));
    return fits ? { do: "fill", parts: [{ label, kind, value }] } : null;
  }
  return null;
}

const LACKS = set(
  "missing left need needs needed required empty miss missed forget forgot forgotten else falta faltan faltando falto necesitas necesita necesito queda quedan vacio vacios vacia vacias obligatorio obligatorios obligatoria obligatorias mas olvide olvido",
);
const ASKING = set("what whats which is are do does did anything something am que cual cuales algo falta faltan me queda quedan");
const ABOUT_IT = set(
  "still else more you we i it the this that a form field fields box boxes blank blanks information info details data to fill in out save for now here yet have has be any there of on got enter say tell put add complete finish " +
    "otra otro cosa cosas todavia aun te nos se le hace hay que por llenar poner completar campo campos casilla casillas datos dato informacion para guardar guardarlo el la los las lo un una este esta esto formulario aqui en de es son tengo tienes algun alguna debo decir",
);
const COMPLETE = new Set(
  (
    "anything else,what else,is that all,is that it,is that everything,is this all,is that all of it,am i done,are we done,are we finished,am i finished,is it complete,is it ready,is it done,is this complete,is this ready,is the form complete,is the form ready,is it all there,is everything there,is everything filled in,is everything filled out," +
    "can i save,can i save it,can i save it now,can i save this,can we save,can we save it,ready to save,is it ready to save,what now,whats next,what is next,what comes next,what do i do now," +
    "algo mas,que mas,es todo,ya es todo,eso seria todo,esta completo,ya esta completo,esta completa,ya esta completa,esta listo,ya esta listo,ya termine,ya terminamos,ya puedo guardar,ya lo puedo guardar,puedo guardar,puedo guardarlo,ya puedo guardarlo,lo puedo guardar,podemos guardar,esta todo,ya esta todo,que sigue,ahora que,y ahora que,que hago ahora"
  ).split(","),
);
/** "What is still missing?", "is that all?", "¿qué falta?". */
export function asksMissing(n: string[]): boolean {
  let words = n;
  while (words.length > 1 && /^(ok|okay|so|and|then|well|now|y|entonces|bueno|pues|ahora)$/.test(words[0]!)) words = words.slice(1);
  return (
    COMPLETE.has(n.join(" ")) ||
    COMPLETE.has(words.join(" ")) ||
    (words.length > 1 && words.length <= 12 && ASKING.has(words[0]!) && words.some((w) => LACKS.has(w)) && words.every((w) => ASKING.has(w) || LACKS.has(w) || ABOUT_IT.has(w)))
  );
}

/* ------------------------------------------------------------------ dates */

/** A period is about what was, not about what comes: "from October 1" in December is this October, and "to October 31" the first one after it. */
function inPeriod(words: Word[], f: Field, from: string | null): Word[] {
  const said = readDate(
    words.map((w) => w.n),
    undefined,
    true,
  );
  if (!said?.guess) return words;
  const today = isoDay(new Date());
  const year = Number(said.day.slice(0, 4));
  const all = [-2, -1, 0, 1].map((by) => `${year + by}${said.day.slice(4)}`);
  const starts = /(^| )(from|desde|since)$|^(start|start date|inicio)$/.test(f.label.join(" "));
  const gap = (day: string) => Math.abs(Date.parse(day) - Date.parse(today));
  const day = starts ? all.findLast((d) => d <= today) : (from && all.find((d) => d >= from)) || all.toSorted((a, b) => gap(a) - gap(b))[0];
  return day ? toWords(day) : words;
}
/** Is this all a date, or a time, for that box? */
function isDay(words: Word[], box: Field): boolean {
  const n = words.map((w) => w.n);
  const day = readDate(n, undefined, true);
  // "May" and "March" alone are only something where a month is asked for.
  if (day?.used === n.length) return day.month !== "alone" || box.month === true;
  return readTime(n)?.used === n.length;
}
/** "Due date 10…": the rest of the date is still to come. */
export function dayBegun(parts: Part[]): boolean {
  const last = parts.at(-1);
  if (
    last?.value.length !== 1 ||
    !(["date", "due", "start", "end"].includes(last.kind ?? "") || /\b(date|day|fecha|dia|from|to|until|desde|hasta|when|cuando)\b/.test(last.label.join(" ")))
  )
    return false;
  return /^\d{1,2}$/.test(last.value[0]!.n) || readDate([last.value[0]!.n], undefined, true)?.month === "alone";
}
const FROM = list("from,since,starting,beginning,start date,starting on,starting from,desde,desde el,a partir de,a partir del,del,de");
const TILL = list("to,until,till,til,through,thru,up to,ending,end date,ending on,as of,hasta,hasta el,al,a");
const IT_IS = list(
  "it is,its,it was,that is,make it,change it to,set it to,set it,change it,i said,i mean,es,es el,seria,seria el,que sea,ponlo en,ponlo,cambialo a,cambialo al,la fecha es,fecha es,the date is,date is,date,fecha,day,dia",
);
const SHOW = list(
  "show,show me,show me the period,show the period,the period,period,set the period,change the period,the dates,dates,everything,muestra,muestrame,el periodo,periodo,cambia el periodo,las fechas,fechas",
);
/** How a box for a date is called: its own name, and for a period "from" and "to". */
const calledFor = (f: Field, days: Field[]): string[][] => {
  const name = f.label.join(" ");
  const own = [f.label, [...f.label, "date"], ["fecha", ...f.label], ["fecha", "de", ...f.label]];
  if (/(^| )(from|desde|since)$|^(start|start date|inicio)$/.test(name)) return [...own, ...FROM];
  if (/^(to|until|hasta|as of|al|end|end date|fin)$/.test(name)) return [...own, ...TILL];
  return days.length === 1 ? [...own, ["date"], ["day"], ["fecha"], ["dia"]] : own;
};
/**
 * "10 12 2001", while the calendar is open or the cursor stands in a box for a date, goes in there before anything else is made of it.
 * And on a page without a form: "from October 1 to October 31".
 */
export function readDays(raw: Word[], form: Form): Part[] | null {
  const verb = anyAt(raw, 0, WRITE);
  const all = [raw, ...(verb && verb.length < raw.length ? [raw.slice(verb.length)] : [])];
  const said = all.flatMap((w) => {
    const is = anyAt(w, 0, IT_IS);
    return is && is.length < w.length ? [w, w.slice(is.length)] : [w];
  });
  const part = (f: Field, value: Word[]): Part => ({ label: f.label, kind: f.kind, value, ...(f.section?.length ? { in: f.section } : {}) });
  const boxes = [...form.fields, ...(form.days ?? [])];
  const own = form.chosen ? boxes.find((f) => isAt(form.chosen, f)) : undefined;
  if (own?.type === "date") {
    const hit = said.find((w) => isDay(w, own) || readYear(w.map((x) => x.n)) !== null);
    if (hit) return [part(own, form.fields.includes(own) ? hit : inPeriod(hit, own, null))];
  }
  // A moment after a day was filled in, its year is still about that box. Another day is for the next empty one, if there is any. One number alone is not.
  const last = !own && form.fresh ? boxes.find((f) => isAt(form.last, f)) : undefined;
  if (last?.type === "date") {
    const hit = said.find((w) => readYear(w.map((x) => x.n)) !== null || ((w.length > 1 || w[0]!.n.length > 2) && isDay(w, last)));
    const day =
      hit &&
      readDate(
        hit.map((w) => w.n),
        undefined,
        true,
      )?.day;
    const more = !day || last.text?.slice(5, 10) === day.slice(5);
    const to = more ? last : (boxes.slice(boxes.indexOf(last) + 1).find((f) => f.type === "date" && f.empty) ?? last);
    if (hit) return [part(to, form.fields.includes(to) ? hit : inPeriod(hit, to, to === last ? null : (last.text ?? null)))];
  }
  const days = form.days ?? [];
  if (!days.length) return null;
  for (const words of all) {
    const shows = anyAt(words, 0, SHOW);
    const parts: Part[] = [];
    let i = shows ? shows.length : 0;
    while (i < words.length) {
      while (i < words.length && (THE.has(words[i]!.n) || /^(and|y)$/.test(words[i]!.n))) i++;
      const hit = days
        .filter((f) => !parts.some((p) => same(p.label, f.label)))
        .flatMap((f) => calledFor(f, days).map((w) => ({ f, w })))
        .filter(({ w }) => at(words, i, w))
        .sort((a, b) => b.w.length - a.w.length)[0];
      if (!hit) break;
      i += hit.w.length;
      const join = anyAt(words, i, list("date to,date is,date,is,to,on,=,es,a,al,en"));
      if (join) i += join.length;
      const rest = words.slice(i);
      const day = readDate(
        rest.map((w) => w.n),
        undefined,
        true,
      );
      if (!day || (day.month === "alone" && !hit.f.month)) break;
      const before =
        parts.at(-1) &&
        readDate(
          parts.at(-1)!.value.map((w) => w.n),
          undefined,
          true,
        );
      parts.push(part(hit.f, inPeriod(rest.slice(0, day.used), hit.f, before?.day ?? null)));
      i += day.used;
    }
    if (parts.length && i === words.length) return parts;
  }
  return null;
}

/* ------------------------------------------------------------------ only a value */

const PRICE = /^\$\d/;
/** "John Smith", "john@…", "305 555 0147": what kind of thing it is, and the empty box it fits. */
export function bareValue(raw: Word[], form: Form, known: (w: string) => boolean): Part[] | null {
  const { fields, chosen } = form;
  let words = spelled(raw);
  const verb = anyAt(words, 0, list("type,type in,enter,write,write down,put,put in,insert,input,fill in,fill in with,say,add,escribe,pon,ponle,anota,ingresa,llena con,agrega"));
  if (verb && verb.length < words.length) words = words.slice(verb.length);
  const n = words.map((w) => w.n);
  const text = words.map((w) => w.o).join(" ");
  const part = (f: Field, value = words, more = false): Part => ({ label: f.label, kind: f.kind, value, ...(f.section?.length ? { in: f.section } : {}), ...(more ? { more } : {}) });
  const own = chosen ? fields.find((f) => isAt(chosen, f)) : undefined;
  const onlyDigits = n.every((w) => /^[+\d().-]+$/.test(w) || readDigits([w]).length > 0 || ["double", "triple", "doble", "o"].includes(w));
  const mail = isMail(text);

  if (own?.type === "long") {
    const other = chosen!.soft && (mail ? "email" : onlyDigits && readDigits(n).length >= 10 ? "phone" : null);
    if (!other || !fields.some((f) => f.kind === other && f.empty)) return [part(own, chosen!.soft ? words : raw, true)];
  } else if (own) {
    // "john@gmail.com" while the phone is asked for goes to the e-mail box.
    const odd = (mail && own.kind !== "email" && fields.some((f) => f.kind === "email")) || (own.kind === "email" && !mail && !/^\S+$/.test(email(text)));
    // The calendar is open, and what they say is no date at all: then it is for another box.
    const other = own.type === "date" && !n.some((w) => /\d/.test(w)) && !n.some((_, i) => readDate(n.slice(i), undefined, true));
    if (!odd && !other && words.length <= 12) return [part(own)];
  }
  const lastAt = fields.findIndex((f) => isAt(form.last, f));
  const inLast = lastAt >= 0 ? areaOf(fields[lastAt]!.section) : [];
  // From the box filled in last on, then from the top.
  const order = [...fields.slice(lastAt + 1), ...fields.slice(0, lastAt + 1)].filter((f) => !areaOf(f.section).length || same(areaOf(f.section), inLast));
  const free = (test: (f: Field) => boolean) => order.find((f) => f.empty && test(f));

  if (mail) {
    const box = free((f) => f.kind === "email");
    return box ? [part(box)] : null;
  }
  // "305 555 0147 city…": the next box was named, but its value did not come yet.
  const stop = n.findIndex((w) => !/^[+\d().-]+$/.test(w));
  const number = onlyDigits ? words : stop > 0 && kindOf(n.slice(stop).join(" ")) ? words.slice(0, stop) : [];
  if (readDigits(number.map((w) => w.n)).length >= 10) {
    const box = free((f) => f.kind === "phone") ?? order.find((f) => f.kind === "phone");
    return box ? [part(box, number)] : null;
  }
  if (!form.busy) return null;
  const money = readNumber(n);
  const coins = ["dollars", "dollar", "bucks", "dolares", "dolar", "pesos"];
  if (money && (PRICE.test(n[0]!) || coins.includes(n.at(-1)!)) && money.used >= n.length - 1) {
    const amounts = fields.filter((f) => f.type === "number" && (f.kind === "amount" || hasKind(f.label.join(" "), "amount")));
    return amounts.length ? [part(amounts[0]!, words.slice(0, money.used))] : null;
  }
  const day = readDate(n);
  if (day && day.used === n.length) {
    const box =
      free((f) => f.type === "date" && f.kind === "due") ?? free((f) => f.type === "date" && ["date", "start"].includes(f.kind ?? "date")) ?? order.find((f) => f.type === "date" && f.kind !== "end");
    return box ? [part(box)] : null;
  }
  if (n.length === 1 && /^\d{5}(-\d{4})?$/.test(n[0]!)) {
    const box = free((f) => f.kind === "zip");
    if (box) return [part(box)];
  }
  if (money && money.used === n.length) {
    const box = lastAt >= 0 ? order[0] : undefined;
    return box?.type === "number" && box.empty ? [part(box)] : null;
  }
  if (/^\d+$/.test(n[0]!) && n.length > 2 && n.length < 14 && /\p{L}/u.test(text)) {
    const box = free((f) => f.kind === "address");
    if (box) return [part(box)];
  }
  if (["calle", "avenida", "carrera"].includes(n[0]!) && n.length > 1) {
    const box = free((f) => f.kind === "address");
    if (box) return [part(box)];
  }
  if (TALK.has(n[0]!) || n.length > 12 || n.every((w) => CHAT.has(w))) return null;
  // The words of a choice: "company", "high".
  for (const f of order) {
    const option = f.options?.find((o) => ways(n).some((w) => same(w, o)));
    if (option) return [part(f)];
  }
  const state = isState(n) === n.length && n[0]!.length > 2 ? free((f) => f.kind === "state") : undefined;
  const city = free((f) => f.kind === "city");
  if (state && !(city && lastAt >= 0 && fields[lastAt]!.kind === "address")) return [part(state)];
  const proper = words.some((w) => /^\p{Lu}/u.test(w.o)) || (n.length <= 3 && !n.some((w) => known(w) || TALK.has(w)));
  if (n.length > 6 && !free((f) => f.kind === "title")) return null;
  // "Twin City Roofing" is a company, where a person and a company are asked for apart.
  if (proper && n.length > 1 && n.length <= 6 && isFirm(n) && !fields.some((f) => f.kind === "name")) {
    const firm = fields.find((f) => f.kind === "company" && (f.type === "radio" || f.empty));
    if (firm) return [{ label: ["company"], kind: "company", value: words }];
  }
  const names = new Set<FieldKind | undefined>(["name", "first", "last", "company", "customer", "vendor", "city", "position", "project"]);
  const first = fields.find((f) => f.kind === "first");
  const last = fields.find((f) => f.kind === "last");
  // A whole name where first and last name are apart.
  if (proper && first?.empty && last?.empty && n.length > 1 && n.length <= 5 && !fields.some((f) => f.kind === "name")) return [{ label: ["name"], kind: "name", value: words }];
  // On an expense the name is what it was for: "gas for the truck".
  const costs = fields.some((f) => f.type === "number" && f.kind === "amount");
  const box = free(
    (f) =>
      (f.type === "text" || f.type === "choice") &&
      (names.has(f.kind) && !(costs && f.kind === "name")
        ? proper && n.length <= 5
        : f.kind === "title" || f.kind === "name" || (!f.kind && hasKind(f.label.join(" "), "name"))
          ? n.length > 1 || proper
          : false),
  );
  // A new record first needs its name; with one, only the next boxes in line.
  return box ? [part(box)] : null;
}
