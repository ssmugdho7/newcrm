/**
 * Voice commands, part 2: the names of the boxes on a form, in both languages, and cutting a
 * sentence at those names: "John Smith phone 305… city Miami". Pure code.
 */
import { alike, isSmall, plain, readNumber, words, type Word } from "./words";

export type FieldKind =
  | "name"
  | "first"
  | "last"
  | "company"
  | "phone"
  | "email"
  | "amount"
  | "date"
  | "due"
  | "start"
  | "end"
  | "address"
  | "city"
  | "state"
  | "zip"
  | "description"
  | "notes"
  | "title"
  | "customer"
  | "category"
  | "website"
  | "position"
  | "quantity"
  | "status"
  | "source"
  | "priority"
  | "assigned"
  | "tags"
  | "project"
  | "vendor"
  | "reference"
  | "country"
  | "location";
/** One thing to write. `kind` when we know the word ("teléfono"), and always the words that were said. */
export type Part = {
  label: string[];
  kind?: FieldKind;
  value: Word[];
  /** Written by the AI: put in as it is. */
  exact?: string;
  /** The heading above the box, when the form has the same box twice: "billing address". */
  in?: string[];
  /** Goes behind what is already there: notes are often said in pieces. */
  more?: boolean;
  /** "First name", "last name": one half of a box that takes the whole name. */
  half?: "first" | "last";
};

/* ------------------------------------------------------------------ box names in both languages */

export const KINDS: Record<FieldKind, string[]> = Object.fromEntries(
  (
    [
      ["first", "first name,nombre de pila,primer nombre"],
      ["last", "last name,surname,family name,apellido,apellidos"],
      ["company", "company name,company,business name,business,nombre de la empresa,nombre de la compania,nombre del negocio,empresa,compania,negocio"],
      ["name", "full name,name,named,called,call,nombre completo,nombre,llamado,llamada,llamados,se llama,de nombre,que se llama"],
      [
        "phone",
        "phone number,his number,her number,their number,contact number,su numero,numero de contacto,phone,cell phone,cell,mobile,mobile number,telephone,numero de telefono,telefono,celular,numero de celular,movil",
      ],
      ["email", "email address,email,e-mail,correo electronico,correo,direccion de correo,mail"],
      ["amount", "amount,price,cost,rate,total amount,value,monto,cantidad total,importe,precio,costo,valor"],
      ["due", "due date,due,deadline,expiry date,valid until,open till,fecha de vencimiento,fecha limite,vencimiento,vence,valido hasta"],
      ["start", "start date,starts on,starts,start,fecha de inicio,inicio,empieza,comienza"],
      ["end", "end date,ends on,ends,end,fecha de fin,fecha final,fin,termina"],
      ["date", "date,fecha"],
      ["address", "street address,address,street,direccion,calle,domicilio"],
      ["city", "city,town,ciudad"],
      ["state", "state,estado,provincia"],
      ["zip", "zip code,zip,postal code,codigo postal"],
      ["country", "country,pais"],
      ["location", "where,location,place,donde,lugar,ubicacion"],
      ["description", "description,details,descripcion,detalles"],
      ["notes", "note,notes,comment,comments,message,nota,notas,comentario,comentarios,mensaje"],
      ["title", "title,subject,what was it for,what is it for,topic,titulo,asunto,tema,concepto,para que fue,para que es"],
      ["customer", "customer,client,bill to,cliente"],
      ["category", "category,type,categoria,tipo"],
      ["website", "website,web site,site,sitio web,pagina web"],
      ["position", "position,job title,puesto,cargo"],
      ["quantity", "quantity,qty,cantidad"],
      ["status", "status,stage,estatus,etapa"],
      ["source", "source,origen,fuente,procedencia"],
      ["priority", "priority,prioridad"],
      ["assigned", "assigned to,assign it to,assign to,assign,assigned,assignees,assignee,asignalo a,asignala a,asignale a,asignado a,asignada a,asignado,asignados,asignar a"],
      ["tags", "tags,tag,etiquetas,etiqueta"],
      ["project", "project,proyecto"],
      ["vendor", "vendor,supplier,subcontractor,proveedor,subcontratista"],
      ["reference", "reference,reference number,referencia,numero de referencia"],
    ] as Array<[FieldKind, string]>
  ).map(([k, text]) => [k, text.split(",").map(plain)]),
) as Record<FieldKind, string[]>;
const KIND_WORDS = Object.entries(KINDS)
  .flatMap(([kind, names]) => names.map((name) => ({ kind: kind as FieldKind, w: name.split(" ") })))
  .sort((a, b) => b.w.length - a.w.length);

/** Which kind of box a label on the screen is ("Número de teléfono" → phone). */
export function kindOf(label: string): FieldKind | undefined {
  const text = plain(label.replace(/\(.*?\)|\*/g, ""));
  return KIND_WORDS.find((k) => k.w.join(" ") === text)?.kind;
}

/** A longer label that has the kind in it: "Expense date" is a date. */
export function hasKind(label: string, kind: FieldKind): boolean {
  const text = ` ${plain(label)} `;
  return KINDS[kind].some((k) => text.includes(` ${k} `));
}

const JOIN = new Set([
  "to",
  "as",
  "is",
  "a",
  "como",
  "es",
  "con",
  "with",
  "and",
  "y",
  "number",
  "numero",
  "equals",
  "igual",
  "en",
  "in",
  "on",
  "of",
  "de",
  "for",
  "the",
  "el",
  "la",
  "su",
  "his",
  "her",
  "their",
]);
/** Words that name a box even in the middle of free text; the others need a value that clearly follows. */
const STRONG = new Set("category categoria priority prioridad name named called nombre llamado llamada llamados amount monto importe".split(" "));
export const LONG = new Set<FieldKind | undefined>(["notes", "description", "title", "address"]);
const saysNumber = (w: string | undefined) => w !== undefined && (/^[+$]?\d/.test(w) || (readNumber([w])?.value ?? 100) < 10);

/**
 * Cut "John Smith phone 305 555 0199 email john@…" at the box names. `labels` are the boxes on the
 * screen; with `strict` free text may come first ("call the city about the permit"). `named`: that text is
 * a name, so after two words of it "city Tampa" is a box.
 */
export function cutParts(list: Word[], labels: string[][] = [], strict = false, named = false): { lead: Word[]; parts: Part[] } {
  const lead: Word[] = [];
  const parts: Part[] = [];
  let now: Part | null = null;
  const all = labels
    .filter((l) => l.length)
    .map((w) => ({ w, kind: kindOf(w.join(" ")) }))
    .sort((a, b) => b.w.length - a.w.length);
  for (let i = 0; i < list.length;) {
    // "High priority" says it the other way round.
    const level = ["priority", "prioridad"].includes(list[i + 1]?.n ?? "") && !(now && LONG.has(now.kind)) && /^(high|highest|low|medium|normal|urgent|alta|baja|media|urgente)$/.test(list[i]!.n);
    if (level) {
      parts.push({ label: ["priority"], kind: "priority", value: [list[i]!] });
      now = null;
      i += 2;
      continue;
    }
    const at = (w: string[]) =>
      w.length <= list.length - i && w.every((x, k) => list[i + k]!.n === x || (x.length > 5 && list[i + k]!.n !== "call" && alike(list[i + k]!.n, x) >= 0.95));
    const onScreen = all.find((l) => at(l.w));
    const known = KIND_WORDS.find((k) => at(k.w));
    const hit = known && (!onScreen || known.w.length >= onScreen.w.length) ? known : onScreen;
    const after = list[i + (hit?.w.length ?? 0)];
    const joined = after && ["is", "to", "es", "as"].includes(after.n);
    const shaky =
      hit &&
      hit.w.length === 1 &&
      !joined &&
      (now
        ? LONG.has(now.kind) && !(now.kind === "address" && (["city", "zip", "country"].includes(hit.kind ?? "") || (hit.kind === "state" && isState(list.slice(i + 1).map((w) => w.n)) > 0)))
        : strict &&
          !(named && lead.length > 1 && hit.kind && hit.kind !== "title") &&
          !STRONG.has(hit.w[0]!) &&
          !(["phone", "address", "zip", "quantity", "amount"].includes(hit.kind ?? "") && saysNumber(after?.n)) &&
          !(hit.kind === "email" && list.slice(i + 1, i + 5).some((w) => /@|^(at|arroba)$/.test(w.n))));
    // "123 Main Street": still the address.
    if (hit && hit.kind === "address" && now?.kind === "address") {
      now.value.push(...list.slice(i, i + hit.w.length));
      i += hit.w.length;
      continue;
    }
    // "phone number": already the phone; the same box twice in a row is part of the value.
    if (hit && after && !shaky && !(now && !now.value.length)) {
      now = { label: hit.w, kind: hit.kind, value: [] };
      parts.push(now);
      i += hit.w.length;
      while (i < list.length - 1 && JOIN.has(list[i]!.n) && !now.value.length) i++;
      continue;
    }
    (now ? now.value : lead).push(list[i]!);
    i++;
  }
  // Loose joining words at the end of a value: "Smith and", "Pérez con".
  for (const v of [lead, ...parts.map((p) => p.value)]) while (v.length > 1 && ["and", "y", "with", "con", "his", "her", "su", "the", "el", "la", "tambien", "also"].includes(v.at(-1)!.n)) v.pop();
  return { lead, parts: parts.filter((p) => p.value.length) };
}

/** Close kinds stand in for each other: "name" is a task's subject. */
export const NEAR: Partial<Record<FieldKind, FieldKind[]>> = {
  name: ["name", "title", "company", "first"],
  title: ["title", "name"],
  due: ["due", "date", "start", "end"],
  date: ["date", "due", "start"],
  start: ["start", "date"],
  end: ["end", "due"],
  notes: ["notes", "description"],
  description: ["description", "notes"],
  amount: ["amount"],
  company: ["company", "name"],
  customer: ["customer"],
  vendor: ["vendor"],
  address: ["address", "location"],
  location: ["location", "address"],
};

/* ------------------------------------------------------------------ places */

const STATES =
  "alabama al,alaska ak,arizona az,arkansas ar,california ca,colorado co,connecticut ct,delaware de,florida fl,georgia ga,hawaii hi,idaho id,illinois il,indiana in,iowa ia,kansas ks,kentucky ky,louisiana la,maine me,maryland md,massachusetts ma,michigan mi,minnesota mn,mississippi ms,missouri mo,montana mt,nebraska ne,nevada nv,new hampshire nh,new jersey nj,new mexico nm,new york ny,north carolina nc,north dakota nd,ohio oh,oklahoma ok,oregon or,pennsylvania pa,rhode island ri,south carolina sc,south dakota sd,tennessee tn,texas tx,utah ut,vermont vt,virginia va,washington wa,west virginia wv,wisconsin wi,wyoming wy,puerto rico pr,nueva york ny,carolina del norte nc,carolina del sur sc,nuevo mexico nm,luisiana la,misisipi ms,pensilvania pa,distrito de columbia dc,district of columbia dc"
    .split(",")
    .map((s) => [s.slice(0, -3).split(" "), s.slice(-2)] as const);
/** How many words at the start are a state of the U.S.: "north carolina", "FL". */
export const isState = (list: string[]) => STATES.reduce((most, [name, short]) => Math.max(most, name.every((w, i) => list[i] === w) ? name.length : list[0] === short ? 1 : 0), 0);
const COUNTRIES =
  "united states of america,united states,usa,u.s.a,us,u.s,estados unidos,eeuu,canada,mexico,puerto rico,venezuela,colombia,cuba,spain,espana,honduras,guatemala,el salvador,nicaragua,costa rica,panama,peru,ecuador,argentina,chile,brazil,brasil,dominican republic,republica dominicana,haiti,jamaica,bahamas,united kingdom,reino unido,india,bangladesh"
    .split(",")
    .map((c) => c.split(" "));
export const isCountry = (list: string[]) => COUNTRIES.reduce((most, c) => Math.max(most, c.every((w, i) => list[i] === w) ? c.length : 0), 0);
const ROAD = new Set(
  "street st avenue ave av road rd drive dr lane ln boulevard blvd court ct way place pl circle cir terrace ter highway hwy parkway pkwy trail trl loop square plaza alley run path pike".split(" "),
);
export const isRoad = (w: string) => ROAD.has(w);
const SIDE = new Set("north south east west n s e w nw ne sw se northwest northeast southwest southeast norte sur este oeste".split(" "));
const UNIT = new Set("apartment apt unit suite ste number floor lot building bldg apartamento unidad piso local numero #".split(" "));

/** "123 Main Street Miami Florida 33101" → the street, and the city, state, zip code and country behind it. */
export function places(list: Word[], street: boolean): { rest: Word[]; found: Partial<Record<"city" | "state" | "zip" | "country", Word[]>> } {
  let rest = list.filter((w, i) => !(i > 0 && ["comma", "coma"].includes(w.n)));
  const found: ReturnType<typeof places>["found"] = {};
  const n = (from: number) => rest.slice(from).map((w) => w.n);
  const cut = (key: keyof typeof found, from: number) => {
    found[key] = rest.slice(from);
    rest = rest.slice(0, from);
  };
  const zip = () => {
    if (rest.length > 1 && /^\d{5}(-\d{4})?$/.test(rest.at(-1)!.n) && !UNIT.has(rest.at(-2)!.n)) cut("zip", rest.length - 1);
  };
  const tail = (is: (list: string[]) => number) => [4, 3, 2, 1].find((k) => rest.length > k && is(n(rest.length - k)) === k);
  zip();
  const land = tail(isCountry);
  if (land && !(rest.at(-1)!.n === "us" && street && !found.zip)) cut("country", rest.length - land);
  zip();
  // "FL", but not the "la" of "calle la": two letters count in capitals or in front of a zip code.
  const state = tail((l) => (l.length === 1 && l[0]!.length === 2 && !found.zip && !/^\p{Lu}{2}$/u.test(rest.at(-1)!.o) ? 0 : isState(l)));
  if (state) cut("state", rest.length - state);
  if (!street) return { rest, found };
  // The city is what stands behind "Street", "Street NW" or "Street apt 5".
  let end = rest.findLastIndex((w, i) => i > 0 && ROAD.has(w.n)) + 1;
  if (end > 1) {
    while (end < rest.length && SIDE.has(rest[end]!.n)) end++;
    if (end < rest.length && UNIT.has(rest[end]!.n)) end += 2;
    else if (/^#?\d/.test(rest[end]?.n ?? "")) end++;
  } else if (found.state || found.zip) end = rest.findLastIndex((w, i) => i > 0 && /^#?\d/.test(w.n)) + 1;
  const city = rest.slice(end);
  if (end > 1 && city.length && city.length <= 3 && city.every((w) => !/\d/.test(w.n))) cut("city", end);
  return { rest, found };
}

/** The words of a label: "Percent due now (%) *" → percent due now. */
export const labelWords = (label: string) => {
  const own = words(label.replace(/\(.*?\)|[*#:]/g, " "));
  return own.length ? own : words(label);
};

/** "Billing address" → billing, facturacion: which of two addresses a box belongs to. Nothing for the main one. */
export function areaOf(section: string[] | undefined): string[] {
  const text = ` ${(section ?? []).join(" ")} `;
  const areas = AREAS.filter((a) => a.some((w) => text.includes(` ${w} `)));
  // "Billing & shipping" is the heading above both.
  const own = (section?.length ?? 0) === 1 || /address|direccion|domicilio|item|articulo|line/.test(text);
  return areas.length === 1 && own ? areas[0]! : [];
}
const AREAS = ["billing,facturacion,cobro", "shipping,delivery,envio,entrega"]
  .map((a) => a.split(","))
  .concat(Array.from({ length: 30 }, (_, i) => [`item ${i + 1}`, `articulo ${i + 1}`, `line ${i + 1}`]));

/* ------------------------------------------------------------------ the same word in the other language */

/** The same button in the other language, for people who speak one and read the other. */
const SAME = [
  "save,guardar",
  "save changes,guardar cambios",
  "cancel,cancelar",
  "close,cerrar",
  "edit,editar",
  "add,agregar,añadir",
  "new,nuevo,nueva",
  "create,crear",
  "filters,filter,filtros,filtrar",
  "search,buscar",
  "next,siguiente",
  "previous,anterior",
  "back,volver,atrás,regresar",
  "export,exportar",
  "import,importar",
  "print,imprimir",
  "download,descargar",
  "preview,vista previa",
  "view,ver",
  "columns,columnas",
  "today,hoy",
  "month,mes",
  "week,semana",
  "day,día",
  "list,lista",
  "board,kanban,tablero",
  "overview,summary,resumen",
  "notes,notas",
  "files,attachments,archivos,adjuntos",
  "tasks,tareas",
  "contacts,contactos",
  "reminders,recordatorios",
  "projects,proyectos",
  "invoices,facturas",
  "estimates,presupuestos",
  "proposals,propuestas",
  "contracts,contratos",
  "payments,pagos",
  "expenses,gastos",
  "tickets,support,soporte",
  "statement,estado de cuenta",
  "profile,perfil",
  "settings,configuración,ajustes",
  "details,detalles",
  "more,más",
  "actions,acciones",
  "options,opciones",
  "copy,copiar",
  "all,todos,todas",
  "map,mapa",
  "calendar,calendario",
  "record payment,registrar pago",
  "payment method,payment mode,mode of payment,payment type,método de pago,forma de pago,medio de pago,modo de pago,method,método",
  "upload,subir",
  "billable,facturable",
  "public,público,pública",
  "united states,usa,us,united states of america,estados unidos,eeuu,ee uu",
  "canada,canadá",
  "mexico,méxico",
  "spain,españa",
  "won,ganado,ganada",
  "lost,perdido,perdida",
  "euro,euros",
  "dollar,dollars,dólar,dólares",
  "start timer,iniciar cronómetro",
  "stop timer,detener cronómetro",
  "clear,borrar,limpiar",
  "apply,aplicar",
  "reset,restablecer",
  "activity,actividad",
  "history,historial",
  "team,equipo",
  "members,miembros",
  "convert,convertir",
  "customer,client,cliente",
  "lead,prospecto",
  "invoice,factura",
  "estimate,presupuesto",
  "project,proyecto",
  "task,tarea",
  "expense,gasto",
  "contact,contacto",
  "note,nota",
  "file,archivo",
  "reminder,recordatorio",
  // Choices in lists
  "high,alta,alto",
  "medium,media,medio",
  "low,baja,bajo",
  "urgent,urgente",
  "cash,efectivo",
  "check,cheque",
  "card,tarjeta",
  "credit card,tarjeta de crédito",
  "bank transfer,transferencia,transferencia bancaria",
  "materials,materiales",
  "fuel,gas,gasolina,combustible",
  "travel,viajes,viaje",
  "insurance,seguro,seguros",
  "rent,alquiler,renta",
  "labor,mano de obra",
  "tools,herramientas",
  "not started,sin empezar,sin iniciar",
  "in progress,en progreso,en curso",
  "finished,complete,completed,terminado,terminada,completo",
  "on hold,en espera",
  "website,web,sitio web",
  "referral,referido,recomendación",
  "none,ninguno,ninguna",
  "individual,person,persona,homeowner,particular",
  "company,business,empresa,negocio",
  "meeting,reunión",
  "call,llamada",
  "email,correo",
].map((s) => s.split(",").map((x) => words(x)));
const twin = (w: string) =>
  SAME.filter((g) => g.some((x) => x.length === 1 && x[0] === w))
    .flat()
    .filter((x) => x.length === 1)
    .map((x) => x[0]!);

/** The spoken words, and the same with each word in the other language. */
export function ways(spoken: string[]): string[][] {
  const out = [spoken];
  const joined = spoken.join(" ");
  for (const g of SAME) if (g.some((x) => x.join(" ") === joined)) out.push(...g);
  const core = spoken.filter((w) => !isSmall(w));
  core.forEach((w, i) => twin(w).forEach((t) => out.push(core.map((x, k) => (k === i ? t : x)))));
  if (core.length === 2) for (const a of twin(core[0]!)) for (const b of twin(core[1]!)) out.push([a, b]);
  return out.slice(0, 40);
}

/** What people call the columns of a list: in the other language, or by what is in them. */
export const COLUMNS = [
  "date,fecha,day,dia,newest,latest,oldest,recent,created,nuevos,recientes,antiguos,mas nuevos",
  "name,nombre,company,empresa,customer,cliente,title,titulo,subject,asunto,alphabet,alphabetical,alfabetico,alfabeto,item,vendor,proveedor",
  "amount,total,monto,cantidad,price,precio,value,valor,money,cost,costo,importe,dinero",
  "status,estado,estatus,stage,etapa",
  "number,numero,invoice,factura,id",
  "due,due date,vencimiento,fecha de vencimiento,deadline",
  "phone,telefono",
  "email,correo",
  "priority,prioridad",
  "city,ciudad",
  "assigned,asignado,responsable",
].map((g) => g.split(","));

/** Words that make a name the name of a company: "Blue Ocean Pools", "Panadería La Rosa". No word here is a usual last name. */
const FIRM = new Set(
  (
    "inc llc llp pllc corp corporation company co ltd group service services construction roofing solutions enterprises enterprise builders contractor contractors contracting remodeling renovation renovations restoration plumbing electric electrical landscaping landscape lawn " +
    "pools painting flooring cabinets kitchens windows doors fencing paving concrete masonry drywall insulation hvac heating cooling mechanical engineering architects architecture design designs interiors developers development properties property realty homes apartments condos " +
    "condominium condominiums hoa association management investments holdings capital partners associates logistics transport trucking towing automotive motors foods restaurant cafe bakery grill pizza pizzeria motel resort salon clinic medical dental pharmacy hospital academy " +
    "university ministries foundation market supermarket store stores shop boutique studio studios media marketing tech technologies technology software systems supply supplies wholesale rentals manufacturing industries international warehouse storage cleaning security insurance " +
    "consulting agency farms nursery brothers bros sons compania empresa empresas servicios construccion construcciones constructora grupo hermanos hijos asociados inmobiliaria restaurante panaderia tienda mercado supermercado colegio clinica farmacia taller transportes techos " +
    "plomeria jardineria pinturas piscinas limpieza ferreteria muebleria fundacion consultores soluciones propiedades inversiones importaciones distribuidora"
  ).split(" "),
);
/** These are last names too, so there has to be more to it: "Grace Community Church". */
const MAYBE_FIRM = new Set("church iglesia hotel bank banco school escuela college center centro auto electric spa".split(" "));
export const isFirm = (name: string[]) => name.some((w) => FIRM.has(w) || (name.length > 2 && MAYBE_FIRM.has(w)));
