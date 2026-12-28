/**
 * Voice commands, part 25: the names of boxes and settings, in both languages. "Fecha de vencimiento" finds the box
 * "Due date", "the invoice prefix" the setting Finance → Invoices → Number prefix. Pure code.
 */
import { kindOf, labelWords } from "./fields";
import { alike, isSmall, plain, words } from "./words";

/** Loaded a moment later: until then only the English names are known. */
let spanish: Record<string, string> = {};
const slug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
/** The screen texts of this CRM in Spanish. Whole sentences are no names of boxes. */
export function knowSpanish(texts: Record<string, string>) {
  spanish = Object.fromEntries(Object.entries(texts).filter(([text]) => text.length < 60).map(([text, there]) => [slug(text), there]));
  english = null;
}
export const toSpanish = (label: string): string | undefined => spanish[slug(label)];

/** Different words for the same box. */
const SAME = [
  "salary,pay,pay rate,wage,wages,pay per hour,pay per pay period,salario,sueldo,paga,tarifa de pago",
  "hourly rate,rate per hour,hourly pay,hourly wage,tarifa por hora,pago por hora,precio por hora",
  "license plate,license plate number,plate,plate number,tag number,placa,placas,matricula,numero de placa",
  "time zone,timezone,zona horaria",
  "department,departments,member of departments,departamento,departamentos",
  "administrator,admin,administrator full access,administrador",
  "email signature,signature,firma,firma de correo electronico,firma del correo",
  "tax rate,tax rate percent,percentage,percent,tasa,porcentaje",
  "price,rate,unit price,cost,precio,tarifa",
  "language,default language,idioma",
  "lead source,source,origen,fuente",
  "assigned to,assignee,assignees,assigned,responsable,owner,person in charge,staff,technician,worker,tecnico,encargado,encargada",
  "insurer,insurance company,insurance,aseguradora,compania de seguros",
  "provider,maker,manufacturer,brand,proveedor,fabricante,marca",
  "minimum,minimum stock,reorder level,low stock,minimo",
  "place,location,where,lugar,ubicacion",
  "origin,where it comes from,origen",
  "destination,where it goes,destino",
  "title,name,titulo,nombre",
  "deadline,due date,fecha limite,fecha de vencimiento",
  "amount,value,deal value,total,monto,valor",
  "vat number,tax id,tax number,ein,numero de impuestos",
  "zip code,zip,postal code,codigo postal",
  "mileage,miles,odometer,millas,kilometraje",
  "smtp host,mail server,smtp server,email server,servidor de correo",
  "sender name,from name,nombre del remitente",
  "job title,position,puesto,cargo",
  "birthday,date of birth,birth date,cumpleanos,fecha de nacimiento",
].map((group) => group.split(","));

let english: Map<string, string[]> | null = null;
/** The Spanish words of the CRM, and what is said in English for them. */
function fromSpanish(): Map<string, string[]> {
  if (english) return english;
  english = new Map();
  for (const [key, text] of Object.entries(spanish)) {
    const name = plain(text);
    if (name.length < 60) english.set(name, [...(english.get(name) ?? []), key.replace(/_/g, " ")]);
  }
  return english;
}

/** What else the box may be called: in the other language, or with another word. */
export function otherNames(said: string[]): string[] {
  const name = said.join(" ");
  const own = [...(fromSpanish().get(name) ?? []), ...[toSpanish(name) ?? ""].filter(Boolean).map(plain)];
  const same = SAME.filter((g) => [name, ...own].some((x) => g.includes(x))).flat();
  return [...new Set([...own, ...same])].filter((x) => x !== name);
}
/** A name that some box or setting in the CRM has. */
export function isLabel(said: string[]): boolean {
  const name = said.join(" ");
  return kindOf(name) !== undefined || spanish[name.replace(/ /g, "_")] !== undefined || fromSpanish().has(name) || SAME.some((g) => g.includes(name));
}
/** Does the box with this label have one of the other names? `same`: or just this one. */
export const alsoCalled = (said: string[], label: string, same = false) => {
  const name = labelWords(label).join(" ");
  return (same && said.join(" ") === plain(label)) || otherNames(said).some((x) => x === name || x === plain(label));
};

/* ------------------------------------------------------------------ settings */

export type Setting = { group: string; tab: string; label: string; href: string };
const NOTHING = new Set("setting settings option options default standard ajuste ajustes opcion configuracion predeterminado predeterminada number numero".split(" "));

/** How well the words name this setting (0 to 1), in one language. */
function score(said: string[], label: string[], around: string[]): number {
  if (!label.length) return 0;
  const has = (list: string[], w: string) => list.some((x) => alike(w, x) >= 0.85);
  // "Time zone" for "Timezone", and the other way round.
  if (said.join("") === label.join("")) return 1;
  let inLabel = 0;
  for (const w of said) {
    if (has(label, w)) inLabel++;
    else if (!has(around, w) && !NOTHING.has(w)) return 0;
  }
  if (!inLabel) return 0;
  const covered = label.filter((x) => has(said, x) || (said.length > 1 && NOTHING.has(x))).length;
  return 0.5 * (inLabel / said.length) + 0.5 * (covered / label.length) + 0.04 * (inLabel < said.length ? 1 : 0);
}
const big = (list: string[]) => list.filter((w) => !isSmall(w));
/** The settings these words mean, the best first. `company`: "our phone number". */
export function settingsFor(field: string[], all: Setting[], company = false): Array<{ setting: Setting; score: number }> {
  const ways = [field.join(" "), ...otherNames(field)].map((x) => big(words(x))).filter((x) => x.length);
  const hits = all.map((setting) => {
    const tongues = [[setting.label, setting.tab, setting.group], [setting.label, setting.tab, setting.group].map((x) => toSpanish(x) ?? "")].map(([label, tab, group]) => ({
      label: big(labelWords(label!)),
      around: big([...words(tab!), ...words(group!)]),
    }));
    const best = Math.max(...ways.map((w, i) => Math.max(...tongues.map((t) => score(w, t.label, t.around))) - (i ? 0.02 : 0)));
    return { setting, score: best && Math.min(1.1, best + (company && setting.group === "Company" ? 0.1 : 0)) };
  });
  return hits.filter((h) => h.score >= 0.45).sort((a, b) => b.score - a.score);
}
