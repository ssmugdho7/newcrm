/**
 * Voice commands, part 21: how to reach somebody. "What is Parker's phone number?", "¿cuál es el
 * correo de Morgan?", "and the address?". It is said and shown, and no page opens. Pure code.
 */
import type { Ask, Figure, Figures, Told, Where } from "./answers";
import { isSmall, type Lang, type Word } from "./words";

export type Reach = "phone" | "email" | "address";

const OPENER =
  "(?:(?:what is|whats|what are|what was|tell me|give me|read me|get me|show me|find me|find|look up|pull up|let me have|let me see|i need|i want|can i (?:get|have)|(?:can|could|will|would) you (?:give|tell|get|find|show) me|(?:do|have) (?:you|we|i) (?:have|got)|is there|cual es|cual era|cuales son|dime|digame|dame|deme|me (?:das|dices|pasas|puedes? (?:dar|decir|pasar))|(?:puedes?|podrias?) (?:darme|decirme|pasarme)|pasame|muestrame|ensename|necesito|quiero|busca|buscame|tienes|tenemos|tengo|hay|sabes) )";
const THE = "(?:(?:the|a|an|any|el|la|los|las|un|una|algun) )?";
/** What was asked for. "Number" alone is a phone number only next to a name. */
const WAYS: Array<[Reach, string]> = [
  [
    "phone",
    "(?:(?:cell|mobile|home|work|office|contact|direct|best|right) )?(?:phones?|telephones?|cell|cellphone|mobile|numbers?)(?: numbers?)?|(?:numeros?|telefonos?)(?: (?:de )?(?:telefono|celular|contacto|casa|oficina))?|celular|cel|movil",
  ],
  ["email", "e[- ]?mails?(?: address(?:es)?)?|correos?(?: electronicos?)?"],
  ["address", "(?:(?:home|street|mailing|billing|physical) )?address(?:es)?|direccion(?:es)?|domicilio"],
];
/** Everything there is. */
const ALL = "contact (?:info|information|details|data)|(?:datos|informacion) de contacto";
const TO_CALL =
  "(?:(?:please )?(?:call|calling|called|phone|ring|dial)(?: up)?|(?:make|place|start) (?:a |the )?(?:phone ?)?call (?:to|with)|how (?:can|do|could|should) (?:i|we) (?:reach|call|contact|get (?:a )?hold of|get in touch with)|(?:por favor )?(?:llama|llamar|llamale|marca|marcale|marcar)|(?:haz|hacer|hazle) una llamada(?: a)?|como (?:puedo |podemos )?(?:contactar|contacto|contactamos|llamar|llamo|ubicar|ubico|comunicarme con|me comunico con))";
const WHO = "(?:the |this |that |el |la |este |esta )?(?:customer|client|lead|prospect|vendor|person|one|cliente|clienta|prospecto|proveedor|persona)";
/** Whoever the page or the last answer is about. "Show me email" is a page, "show me the email" a question. */
const THEIR = "(?:(?:his|her|their|its|this|that|the|a|an|any|su|sus|el|la|los|las|un|una|algun) |(?:customer|client|lead|vendor)s? )";
const AND = "(?:(?:and|y|also|what about|how about|and what about|que hay de|y que hay de) )";
const NOBODY = new Set(
  (
    "my our your me us mi mis nuestro nuestra tu yours new nuevo nueva another every each all todos todas office oficina company empresa business negocio support soporte help ayuda crm app system sistema website who whose quien anybody somebody someone alguien it that this eso esto " +
    // "Change phone number" is work on the page.
    "change edit update add set save delete remove copy type write put enter clear fix correct cambia cambiar edita editar actualiza agrega pon poner borra quita escribe copia corrige " +
    // "Call back", "call me later", "the call log", "call Peter tomorrow": those are a task, a page, a plan.
    "back later soon number numbers numero numeros tomorrow tonight today yesterday next again log logs history list center sheet queue waiting forwarding settings templates page luego despues pronto manana hoy ayer proximo proxima registro historial lista centro pagina ajustes plantillas"
  ).split(" "),
);
const TITLE = /^(?:customer|client|lead|prospect|vendor|supplier|subcontractor|cliente|prospecto|proveedor|mr|mrs|ms|mister|miss|senor|senora|sr|sra)$/;
const AFTER = /^(?:please|again|por|favor|porfa|now|ahora|too|tambien|on|file|for|me|para|mi)$/;

const whole = (text: string) => new RegExp(`^(?:${text})$`);
const OF = [...WAYS, [undefined, ALL] as const].map(([what, words]) => ({
  what,
  /** "The phone number of Parker" */ of: whole(`(${OPENER})?${THE}(?:${words})(?: on file)? (?:of|for|from|de|del|para) (.+)`),
  /** "Parker's phone number" */ his: whole(`(${OPENER})?${THE}(.+?) (?:${words})`),
  /** "Phone number Rivera Roofing": small words get lost on the way. */ near: whole(`${THE}(?:${words}) (.+)`),
  /** "Their phone number", "and the address" */ bare: whole(`(?:(${OPENER})${THEIR}+|(${AND})${THEIR}*|${THEIR}+)((?:${words}))(?: (?:of|for|de|del|para) ${WHO})?`),
}));
/** Two words that are nothing else, also without "'s" and without "of". */
const PLAIN = /(?:^| )(?:(?:phone|telephone|cell|mobile|contact) number|e?-?mail address|numero de (?:telefono|celular)|correo electronico)(?: |$)/;
const CALL = whole(`${TO_CALL}(?: to| a| al| a la)? (.+)`);
/** "Give Parker a call" */
const RING = whole("give (.+) a (?:call|ring|buzz)|(?:dale|echale) (?:una llamada|un telefonazo|un timbrazo) a (.+)");
const LIVES = whole("where (?:does|do|is) (.+?) (?:live|located)|donde (?:vive|viven|queda|esta ubicad[oa]|se ubica) (.+)");
const THEM = /^(?:him|her|them|this|that|el|ella|ellos|(?:this|that|the|el|la|este|esta) (?:customer|client|lead|prospect|vendor|person|one|cliente|clienta|prospecto|proveedor|persona))$/;

/** The words that make this piece of the sentence, as they were heard. */
function piece(said: Word[], text: string): Word[] {
  for (let from = 0; from < said.length; from++)
    for (let to = said.length; to > from; to--)
      if (
        said
          .slice(from, to)
          .map((w) => w.n)
          .join(" ") === text
      )
        return said.slice(from, to);
  return [];
}
/** `name`: not there when it is about whoever the page or the last answer is about. `clear`: a question also while a form is open. */
export type Reaching = { what?: Reach; name?: string; clear: boolean; /** "Call Parker" */ call?: boolean };

/** "Show me the numbers", "los correos": of many, so nobody's. */
const MANY = /^(?:.* )?(?:phones|telephones|numbers|e?-?mails|addresses|numeros|telefonos|correos|direcciones)\b/;
/** `other`: words that are no name ("invoices", "how"). `days`: "the numbers for October" are nobody's. */
export function readReach(said: Word[], other: (name: Word[]) => boolean, days: (name: Word[]) => boolean): Reaching | null {
  if (!said.length || said.length > 14) return null;
  const text = said.map((w) => w.n).join(" ");
  /** "" for "them", null when it is nobody's name. */
  const nameIn = (found: string | undefined, loose = false): string | null => {
    if (!found) return null;
    if (THEM.test(found)) return "";
    let list = piece(said, found);
    if (loose && days(list)) return null;
    while (list.length > 1 && (isSmall(list[0]!.n) || TITLE.test(list[0]!.n))) list = list.slice(1);
    while (list.length > 1 && AFTER.test(list.at(-1)!.n)) list = list.slice(0, -1);
    if (!list.length || list.length > 4 || list.some((w) => NOBODY.has(w.n) || /^\d+$/.test(w.n)) || other(list)) return null;
    return list.map((w, i) => (i === list.length - 1 ? w.o.replace(/['’]s?$/i, "") : w.o)).join(" ");
  };
  const done = (what: Reach | undefined, name: string, clear: boolean): Reaching => ({ ...(what ? { what } : {}), ...(name ? { name } : {}), clear });
  const loose = !/\b(?:phones?|telephones?|cell|cellphone|mobile|telefonos?|celular|cel|movil|e?-?mails?|correos?|address(?:es)?|direccion(?:es)?|domicilio|contacto?)\b/.test(text);
  const plain = PLAIN.test(text);
  for (const { what, of, his, near, bare } of OF) {
    const alone = bare.exec(text);
    // "The email" alone is a box or a button. "Their email" is a question.
    const theirs = /(?:^| )(?:his|her|their|sus?) /.test(text);
    if (alone && (theirs || ((alone[1] || alone[2]) && !MANY.test(alone[3]!)))) return done(what, "", Boolean(alone[1]));
    if (alone) return null;
    const [, asks, name] = of.exec(text) ?? [];
    const called = nameIn(name, loose);
    if (called !== null) return done(what, called, Boolean(asks));
    const [, opens, owner] = his.exec(text) ?? [];
    // Without a question in front only "Parker's" says so: "customer phone" is no question.
    const whose = owner && (opens || plain || /['’]s?$/i.test(piece(said, owner).at(-1)?.o ?? "")) ? nameIn(owner, loose) : plain ? nameIn(near.exec(text)?.[1]) : null;
    if (whose) return done(what, whose, Boolean(opens));
  }
  const lives = LIVES.exec(text);
  const there = nameIn(lives?.[1] ?? lives?.[2]);
  if (there !== null) return done("address", there, true);
  const ring = RING.exec(text);
  const call = nameIn(ring?.[1] ?? ring?.[2] ?? CALL.exec(text)?.[1]);
  if (call === null) return null;
  // "Call Peter" can also be what a task is called.
  const how = /^(?:how|como) /.test(text);
  return { ...done("phone", call, how), ...(how ? {} : { call: true }) };
}

const NOUN: Record<Reach, [en: string, es: string]> = { phone: ["phone number", "teléfono"], email: ["e-mail address", "correo"], address: ["address", "dirección"] };
const TITLES: Record<Reach, [en: string, es: string]> = { phone: ["Phone", "Teléfono"], email: ["E-mail", "Correo"], address: ["Address", "Dirección"] };
const KINDS = ["phone", "email", "address"] as const;
/** "Parker Household's", "Rivera Roofing Services'" */
const own = (name: string) => `${name}${/s$/i.test(name) ? "’" : "’s"}`;
/** "+1 (813) 555-0142" is dialled as it is, without the signs between. */
const dial = (phone: string) => {
  const number = phone.replace(/(?:ext|x|#).*$/i, "").replace(/[^\d+]/g, "");
  return number.replace(/\D/g, "").length > 6 ? `tel:${number}` : undefined;
};
const mail = (email: string) => (/^[^\s@]+@[^\s@]+$/.test(email) ? `mailto:${email}` : undefined);

/** The first of the rows is the one they asked for, the others are people there. */
export function reached(ask: Ask, f: Figures, lang: Lang, where: Where): Told {
  const es = lang === "es" ? 1 : 0;
  const [first, ...people] = f.rows;
  const name = first?.title || ask.name || "";
  const has = (row: Figure | undefined, what: Reach) => row?.[what] || undefined;
  const what = ask.what ?? KINDS.find((one) => f.rows.some((r) => has(r, one))) ?? "phone";
  const noun = NOUN[what][es];
  const value = has(first, what);
  const someone = people.find((r) => has(r, what));
  const tell = (one: Reach, is: string) => (es ? `${one === "address" ? "La" : "El"} ${NOUN[one][1]} de ${name} es ${is}.` : `${own(name)} ${NOUN[one][0]} is ${is}.`);
  const other = KINDS.find((one) => one !== what && has(first, one));
  // A call is started by a person, never by a voice that may have misheard.
  const tap = ask.call && (value || someone) ? (es ? " Tócalo para llamar." : " Tap it to call.") : "";
  const line = value
    ? tell(what, value)
    : someone
      ? es
        ? `El ${noun} de ${someone.title}, de ${name}, es ${has(someone, what)}.`.replace(/^El dirección/, "La dirección")
        : `${own(someone.title)} ${noun}, at ${name}, is ${has(someone, what)}.`
      : es
        ? `No tengo ${what === "address" ? "la " : ""}${noun} de ${name}${other ? `, solo ${other === "address" ? "la" : "el"} ${NOUN[other][1]}: ${has(first, other)}` : ""}.`
        : `I have no ${noun} for ${name}${other ? `, only the ${NOUN[other][0]}: ${has(first, other)}` : ""}.`;
  const rows = [
    ...KINDS.flatMap((one) => {
      const is = has(first, one);
      if (!is) return [];
      const href = one === "phone" ? dial(is) : one === "email" ? mail(is) : undefined;
      return [{ title: TITLES[one][es], ...(one === "phone" ? { value: is } : { detail: is }), ...(href ? { href } : {}) }];
    }),
    ...people.flatMap((r) => {
      const href = (r.phone && dial(r.phone)) || (r.email && mail(r.email)) || undefined;
      return r.phone || r.email ? [{ title: r.title, ...(r.email ? { detail: r.email } : {}), ...(r.phone ? { value: r.phone } : {}), ...(href ? { href } : {}) }] : [];
    }),
  ];
  const href = first && where.record(first.kind, first.id!);
  if (!rows.length && !href) return { line };
  return { line: line + tap, card: { title: name, rows, ...(href ? { all: { label: es ? "Abrir la ficha" : "Open the record", href } } : {}) } };
}
