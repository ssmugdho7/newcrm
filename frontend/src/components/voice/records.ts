/**
 * Voice commands, part 4: records that exist already. "Edit the first one", "change the phone of
 * Martinez to 305…", "delete this customer", "mark the task as done", "add a note…". Pure code.
 */
import { cutParts, type FieldKind, type Part } from "./fields";
import { endDate, isSmall, ordinal, plain, readNumber, say, type Lang, type Word } from "./words";

/** Which record: the one on the screen, a row of the list, or one with this name. */
export type Target = {
  n?: number;
  q?: string;
  /** "the customer Martinez" */ page?: string;
  href?: string;
  /** The name of its row on that page, for lists without a page for each. */ row?: string;
  /** Which of several with this name, on a calendar or board */ card?: number;
};
export type RecordCommand =
  | { do: "edit"; target: Target; parts: Part[] }
  /** Opens the CRM's own question. Only "yes, delete it" or a tap says yes to it. */
  | { do: "delete"; target: Target; words: string[]; said: string }
  | { do: "mark"; target: Target; words: string[]; said: string }
  /** "Add a note…": a button or a tab on this page. */
  | { do: "add"; words: string[]; said: string; lead: Word[]; parts: Part[]; /** The page only just opened: its button may still come. */ there?: boolean };

const list = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const start = (n: string[], phrases: string[][]) => phrases.find((p) => p.length <= n.length && p.every((w, i) => n[i] === w)) ?? null;
const EDIT = {
  en: list("edit,edit the details of,make changes to,make a change to,modify,change,update,correct,fix,rename,rewrite"),
  es: list("edita,editar,edite,editame,modifica,modificar,modifique,cambia,cambiar,cambiale,cambie,actualiza,actualizar,actualice,corrige,corregir,corrija,arregla,hazle cambios a"),
};
const DELETE = {
  en: list("delete,remove,erase,get rid of,throw away,trash,revoke"),
  es: list("elimina,eliminar,elimine,eliminame,borra,borrar,borre,borrame,quita,quitar,quite,revoca,revocar"),
};
const DELETE_IT = list("eliminalo,eliminala,borralo,borrala,quitalo,quitala");
/** These need a record or a box after them; "change" alone means nothing. */
const LOOSE = new Set("change update correct fix rename rewrite cambia cambiar cambiale cambie actualiza actualizar actualice corrige corregir corrija arregla".split(" "));
const HERE = new Set(
  "this it that these them here record page details info information data one customer client lead contact invoice estimate quote proposal contract project job task ticket expense deal opportunity vendor supplier subcontractor subcontract order bill payment item product note event appointment meeting candidate vehicle truck asset employee staff member document este esta esto ese esa eso lo la registro pagina datos informacion detalles cliente prospecto contacto factura presupuesto estimado propuesta contrato proyecto obra trabajo tarea gasto oportunidad proveedor orden pedido pago articulo producto nota evento cita candidato vehiculo camion empleado documento cotizacion".split(
    " ",
  ),
);
const COUNT = new Set("one ones row record entry result line item fila registro resultado linea".split(" "));
const MARK = { en: list("mark,set,put,move,change,label,flag"), es: list("marca,marcar,marque,marcalo,marcala,pon,poner,ponlo,ponla,cambia,cambialo,cambiala,mueve,muevelo,muevela") };
const STATE = new Set(
  "complete completed done finished progress ongoing started hold paused won lost cancelled canceled open closed active inactive hot junk spam accepted declined draft expired sent approved resolved answered received paid read unread completo completa completada completado terminada terminado terminar hecha hecho lista listo progreso curso espera pausa ganado ganada perdido perdida cancelada cancelado abierta abierto cerrada cerrado activo activa inactivo inactiva aceptada aceptado rechazada rechazado borrador vencida vencido enviada enviado resuelto resuelta recibido recibida pagada pagado basura".split(
    " ",
  ),
);
const FINISH: Array<[string[][], string, Lang]> = [
  [list("complete,finish,check off,tick off,close out"), "complete", "en"],
  [list("close"), "closed", "en"],
  [list("reopen,open again"), "reopen", "en"],
  [list("completa,completar,termina,terminar,finaliza,finalizar"), "complete", "es"],
  [list("cierra,cerrar,cierre"), "closed", "es"],
  [list("reabre,reabrir,abre otra vez,abre de nuevo"), "reopen", "es"],
];

const trim = (words: Word[]) => {
  let out = words;
  while (out.length > 1 && (isSmall(out[0]!.n) || ["his", "her", "their", "its"].includes(out[0]!.n)) && (!HERE.has(out[0]!.n) || /^l[ao]$/.test(out[0]!.n))) out = out.slice(1);
  while (out.length > 1 && ["please", "now", "for", "me", "ahora"].includes(out.at(-1)!.n)) out = out.slice(0, -1);
  return out;
};

export type Kinds = (words: string[]) => { page: string; used: number } | null;

/** "This one", "the second", "Martinez", "the customer Martinez". */
export function targetOf(raw: Word[], kinds: Kinds, most = 6): Target | null {
  const words = trim(raw);
  const n = words.map((w) => w.n);
  if (!n.length || /^(him|her|them|el|ella|ellos)$/.test(n.join(" "))) return {};
  const numbered = /^(?:(?:number|numero|row|fila) )(\w+)$/.exec(n.join(" "));
  const nth = numbered ? (readNumber([numbered[1]!])?.value ?? ordinal(numbered[1]!)) : (ordinal(n[0]!) ?? (/^\d+(st|nd|rd|th)$/.test(n[0]!) ? parseInt(n[0]!, 10) : null));
  if (nth && (numbered || n.length === 1 || n.slice(1).every((w) => COUNT.has(w) || HERE.has(w)))) return { n: nth };
  // "La primera tarea" and "el cliente primero"
  const late = n.length === 2 && HERE.has(n[0]!) ? ordinal(n[1]!) : null;
  if (late) return { n: late };
  if (n.every((w) => HERE.has(w) || isSmall(w))) return {};
  const kind = kinds(n);
  const name = kind ? words.slice(kind.used) : words;
  const q = trim(name.filter((w, i) => !(i === 0 && ["named", "called", "llamado", "llamada", "for", "of", "de", "para", "from"].includes(w.n))));
  if (!q.length || q.length > most) return null;
  return { q: say(q), ...(kind ? { page: kind.page } : {}) };
}

export function readRecord(words: Word[], kinds: Kinds): { command: RecordCommand; lang: Lang; sure: boolean } | null {
  const n = words.map((w) => w.n);

  // "Mark the first task as done", "ponla en progreso"
  for (const lang of ["en", "es"] as const) {
    const verb = start(n, MARK[lang]);
    if (!verb) continue;
    // "Marca la tarea llamar a Pedro como hecha": "como" counts, not the "a" in the name.
    const as = n.findLastIndex((w) => w === "as" || w === "como");
    for (let i = as > verb.length ? as : verb.length; i < n.length; i++) {
      if (!["as", "to", "como", "a", "en", "on", "in"].includes(n[i]!)) continue;
      const state = words.slice(i + 1).filter((w) => !isSmall(w.n));
      if (!state.length || state.length > 3 || !state.some((w) => STATE.has(w.n))) continue;
      const named = words.slice(verb.length, i);
      // "Change the status to finished"
      const target = named.every((w) => isSmall(w.n) || /^(status|stage|estatus|estado|etapa)$/.test(w.n)) ? {} : targetOf(named, kinds);
      if (target) return { command: { do: "mark", target, words: state.map((w) => w.n), said: say(state) }, lang, sure: true };
    }
    // "Mark it complete", "márcala terminada"
    const last = n.at(-1)!;
    if (["mark", "marca", "marcala", "marcalo", "marcar"].includes(verb[0]!) && STATE.has(last) && n.length > verb.length) {
      const target = targetOf(words.slice(verb.length, -1), kinds);
      if (target) return { command: { do: "mark", target, words: [last], said: words.at(-1)!.o }, lang, sure: true };
    }
  }
  // "Open this ticket again", "vuelve a abrir la tarea": the one that is here, and not a page.
  const again = /^(?:open (.+) (?:again|back up)|abre (.+) (?:otra vez|de nuevo)|vuelve a abrir (.+))$/.exec(n.join(" "));
  if (again) {
    const from = again[3] ? 3 : 1;
    const middle = words.slice(from, from + (again[1] ?? again[2] ?? again[3])!.split(" ").length);
    if (middle.some((w) => /^(this|it|that|est[eao]|es[eao]|lo|la|ticket|task|project|job|deal|tarea|proyecto|trabajo|caso)$/.test(w.n)) && middle.every((w) => HERE.has(w.n) || isSmall(w.n)))
      return { command: { do: "mark", target: {}, words: ["reopen"], said: "reopen" }, lang: again[1] ? "en" : "es", sure: true };
  }
  for (const [phrases, state, lang] of FINISH) {
    const verb = start(n, phrases);
    const target = verb && n.length > verb.length ? targetOf(words.slice(verb.length), kinds) : null;
    if (target) return { command: { do: "mark", target, words: [state], said: state }, lang, sure: !target.q };
  }

  if (n.length === 1 && DELETE_IT.some((d) => d[0] === n[0])) return { command: { do: "delete", target: {}, words: [], said: "" }, lang: "es", sure: true };
  for (const lang of ["en", "es"] as const) {
    const verb = start(n, DELETE[lang]);
    if (!verb) continue;
    const rest = trim(words.slice(verb.length));
    const target = targetOf(rest, kinds, 12);
    if (!target) return null;
    return { command: { do: "delete", target, words: rest.map((w) => w.n), said: say(rest) }, lang, sure: true };
  }

  // "Rename Fuel to Gas"
  if (/^(rename|renombra|renombrar)$/.test(n[0]!)) {
    const to = n.findIndex((w, i) => i > 1 && ["to", "as", "a", "como", "por"].includes(w));
    const target = to > 0 && to < n.length - 1 ? targetOf(words.slice(1, to), kinds, 12) : null;
    if (target) return { command: { do: "edit", target, parts: [{ label: ["name"], kind: "name", value: words.slice(to + 1) }] }, lang: n[0] === "rename" ? "en" : "es", sure: true };
  }
  for (const lang of ["en", "es"] as const) {
    const verb = start(n, EDIT[lang]);
    if (!verb) continue;
    const rest = trim(words.slice(verb.length));
    const loose = LOOSE.has(verb[0]!);
    if (!rest.length || rest.length === words.length) return loose ? null : { command: { do: "edit", target: {}, parts: [] }, lang, sure: true };
    // "The phone of Martinez to 305…", "the city to Miami"
    const cut = cutParts(rest);
    const first = cut.parts[0];
    const joined = words.slice(verb.length + 1).some((w) => ["to", "a", "as", "is", "por", "como"].includes(w.n));
    // "Edit the customer Martinez" is a record, no box.
    if (first && !cut.lead.length && !joined && cut.parts.length === 1 && ["customer", "vendor", "project"].includes(first.kind ?? "")) {
      const target = targetOf(rest, kinds);
      if (target?.q) return { command: { do: "edit", target, parts: [] }, lang, sure: true };
    }
    if (first && !cut.lead.length) {
      const of = /^(of|for|de|del|para)$/.test(rest[first.label.length]?.n ?? "");
      if (of) {
        const to = first.value.findIndex((w, i) => i > 0 && ["to", "a", "por"].includes(w.n));
        const target = to > 0 ? targetOf(first.value.slice(0, to), kinds) : null;
        if (target && first.value.length > to + 1) return { command: { do: "edit", target, parts: [{ ...first, value: first.value.slice(to + 1) }, ...cut.parts.slice(1)] }, lang, sure: true };
      }
      if (joined || first.value.length) return { command: { do: "edit", target: {}, parts: cut.parts }, lang, sure: joined };
    }
    // "Martinez's phone to 305…"
    if (first && cut.lead.length && cut.lead.length <= 4) {
      const lead = cut.lead.map((w, i) => (i === cut.lead.length - 1 ? { o: w.o.replace(/['’]s$/, ""), n: w.n.replace(/s$/, /['’]s$/.test(w.o) ? "" : "s") } : w));
      const target = targetOf(lead, kinds);
      if (target) return { command: { do: "edit", target, parts: cut.parts }, lang, sure: true };
    }
    const target = targetOf(rest, kinds, loose ? 6 : 12);
    if (!target || (loose && target.q && !target.page)) return null;
    return { command: { do: "edit", target, parts: [] }, lang, sure: !loose || !target.q };
  }

  return null;
}

const ADD = {
  en: list("add,add in,create,make,new,write,write down,start,upload,log,record,leave,put,take,schedule,set up"),
  es: list("agrega,agregar,agregame,anade,anadir,crea,crear,creame,nuevo,nueva,escribe,escribir,pon,sube,subir,registra,registrar,anota,anotar,deja,programa,agenda"),
};
const NEW = new Set("new add create log set write upload schedule record invite nuevo nueva agregar anadir crear registrar subir escribir programar".split(" "));
/** The same thing on a button or a tab, in both languages. */
const THINGS = new Map<string, string[]>();
for (const group of [
  "note,notes,nota,notas",
  "comment,comments,comentario,comentarios",
  "contact,contacts,contact person,contacto,contactos,persona de contacto",
  "reminder,reminders,recordatorio,recordatorios",
  "file,files,attachment,attachments,document,archivo,archivos,adjunto,documento",
  "activity,activities,actividad,actividades",
  "call,llamada",
  "meeting,reunion",
  "payment,payments,pago,pagos",
  "item,items,line,line item,articulo,articulos,linea",
  "milestone,milestones,hito,hitos",
  "discussion,discussions,discusion",
  "timesheet,timesheets,time entry,hours,horas,registro de horas",
  "group,groups,grupo,grupos",
  "category,categories,categoria,categorias",
  "tag,tags,etiqueta,etiquetas",
  "vehicle,vehicles,truck,vehiculo,vehiculos,camion",
  "asset,assets,tool,activo,herramienta",
  "job,jobs,position,puesto,vacante",
  "interview,interviews,entrevista",
  "product,products,item,producto,productos",
  "announcement,announcements,anuncio,anuncios",
  "goal,goals,meta,metas",
  "article,articles,articulo",
  "report,reports,informe,reporte",
  "todo,to do,pendiente",
  "checklist item,checklist,subtask,subtarea",
  "vendor,vendors,supplier,subcontractor,proveedor,subcontratista",
  "service,services,servicio",
  "fuel,fuel log,gasolina",
  "bank account,account,cuenta,cuenta bancaria",
  "department,departamento",
  "role,rol",
  "template,plantilla",
]) {
  const all = group.split(",");
  for (const w of all) THINGS.set(w, [...(THINGS.get(w) ?? []), ...all]);
}
const TEXTS = new Set("note notes nota notas comment comments comentario comentarios".split(" "));

/** "Add line at bottom": where it goes is not its name. */
export const WHERE = new Set(["top", "bottom", "arriba", "abajo", "final", "principio", "inicio"]);
export function readAdd(words: Word[], n: string[], buttons: () => string[][]): { command: RecordCommand; lang: Lang; sure: boolean } | null {
  for (const lang of ["en", "es"] as const) {
    const verb = start(n, ADD[lang]);
    if (!verb) continue;
    let i = verb.length;
    while (i < n.length - 1 && (isSmall(n[i]!) || ["new", "nuevo", "nueva", "another", "otro", "otra"].includes(n[i]!))) i++;
    const here = buttons();
    for (const size of [3, 2, 1]) {
      if (i + size > n.length) continue;
      const thing = n.slice(i, i + size);
      const all = [thing.join(" "), ...(THINGS.get(thing.join(" ")) ?? [])];
      const known = here.some((b) => {
        const name = b.filter((w) => !/^\d+$/.test(w) && !WHERE.has(w));
        return (
          all.includes(name.join(" ")) ||
          (NEW.has(name[0] ?? "") &&
            all.includes(
              name
                .slice(1)
                .filter((w) => !isSmall(w) && w !== "at")
                .join(" "),
            ))
        );
      });
      if (!known) continue;
      const rest = words.slice(i + size);
      while (rest.length && (isSmall(rest[0]!.n) || ["that", "saying", "says", "que", "diciendo", "called", "named", "llamado", "llamada"].includes(rest[0]!.n))) rest.shift();
      const text = TEXTS.has(thing.join(" "));
      const cut = text ? { lead: [], parts: rest.length ? [{ label: ["note"], kind: "notes" as FieldKind, value: rest }] : [] } : cutParts(rest, [], true, true);
      // "Add a reminder call him tomorrow at 3 pm"
      if (all.includes("reminder") && rest.length) {
        const day = endDate(rest);
        cut.parts = [
          { label: ["note"], kind: "notes", value: day?.rest.length ? day.rest : rest },
          ...(day ? [{ label: ["date"], kind: "date" as FieldKind, value: rest.slice(day.rest.length) }] : []),
        ];
        cut.lead = [];
      }
      return { command: { do: "add", words: all, said: say(words.slice(i, i + size)), lead: cut.lead, parts: cut.parts }, lang, sure: true };
    }
  }
  return null;
}
