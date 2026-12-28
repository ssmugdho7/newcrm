/**
 * Voice commands, part 15: questions about the business. "How much came in this month?", "¿quién me
 * debe?", "and last month?". Fixed rules find out what is asked and about which days, the CRM sends
 * the numbers, and this file makes a sentence and a small table of them. Nothing is opened: people
 * stay on the page they are on. Pure code.
 */
import { reached, readReach, type Reach } from "./reach";
import type { Card, Row } from "./stage";
import { isSmall, plain, readNumber, say, type Lang, type Word } from "./words";

export type About =
  | "leads"
  | "customers"
  | "received"
  | "invoiced"
  | "owed"
  | "overdue"
  | "spent"
  | "profit"
  | "estimates"
  | "best"
  | "appointments"
  | "tasks"
  | "projects"
  | "tickets"
  /** A phone number, an e-mail address, where somebody is. */
  | "contact"
  /** "How is my day?" */
  | "day"
  /** "How is business?" */
  | "business";
export type Ask = {
  about: About;
  /** "this_month", "last_7_days", "month_10", "weekday_5": the same names as on the server. Without: all of them, or what is open now. */ period?: string;
  /** Only what belongs to this customer; for expenses, what they were for. */ name?: string;
  /** The customer they picked, when several have that name. */ id?: number;
  /** With `contact`: it is a lead, a vendor, or somebody who works at a customer. */ kind?: string;
  /** With `contact`: what they want to know of them. */ what?: Reach;
  /** "Call Parker" */ call?: boolean;
  /** Money was asked for, and not how many. */ much?: boolean;
  /** "Who was the last lead?" */ last?: boolean;
  /** Only the late ones. */ late?: boolean;
  /** Tasks of everybody, not only their own. */ team?: boolean;
};
export type Figure = { kind: string; id: number | string | null; title: string; detail?: string | null; cents?: number | null; at?: string | null; count?: number } & Partial<
  Record<Reach, string | null>
>;
/** What the CRM answers. */
export type Figures = {
  /** The customers that fit the name. None: it was probably misheard. */ who?: Array<{ id: number; name: string; detail?: string | null; kind?: string }>;
  /** The first and the last day it is about. */ days?: [from: string, to: string];
  count: number;
  cents?: number;
  in_cents?: number;
  out_cents?: number;
  open?: number;
  late?: number;
  late_cents?: number;
  today?: number;
  team?: number;
  people?: number;
  proposals?: number;
  before?: { count?: number; cents?: number } | null;
  rows: Figure[];
  parts?: Partial<Record<About, Figures>>;
};

/* ------------------------------------------------------------------ which days */

const phrases = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const DAYS: Array<[string, string[][]]> = (
  [
    ["today", "today,todays,this morning,this afternoon,tonight,so far today,hoy,de hoy,el dia de hoy,esta manana,esta tarde,esta noche,en lo que va del dia"],
    ["yesterday", "yesterday,yesterdays,ayer,de ayer,el dia de ayer"],
    ["tomorrow", "tomorrow,tomorrows,manana,de manana,para manana,el dia de manana"],
    ["this_week", "this week,this weeks,so far this week,the week,week to date,esta semana,de esta semana,la semana,en lo que va de la semana"],
    ["last_week", "last week,last weeks,the past week,past week,previous week,la semana pasada,semana pasada,de la semana pasada,la semana anterior"],
    ["next_week", "next week,next weeks,the coming week,la proxima semana,proxima semana,la semana que viene,la semana proxima,la siguiente semana"],
    ["this_month", "this month,this months,so far this month,the month,month to date,este mes,de este mes,el mes,en lo que va del mes,lo que va del mes"],
    ["last_month", "last month,last months,the past month,past month,previous month,el mes pasado,mes pasado,del mes pasado,el mes anterior"],
    ["next_month", "next month,next months,the coming month,el proximo mes,proximo mes,el mes que viene,el mes proximo"],
    ["this_year", "this year,this years,so far this year,the year,year to date,este ano,de este ano,el ano,en lo que va del ano,lo que va del ano"],
    ["last_year", "last year,last years,the past year,previous year,el ano pasado,ano pasado,del ano pasado,el ano anterior"],
  ] as const
).map(([id, text]) => [id, phrases(text)]);
const MONTHS = "january february march april may june july august september october november december".split(" ");
const MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const WEEK = "monday tuesday wednesday thursday friday saturday sunday".split(" ");
const SEMANA = "lunes martes miercoles jueves viernes sabado domingo".split(" ");

/** The days in the words, and the words without them. */
export function takePeriod(list: Word[]): { period?: string; rest: Word[] } {
  const n = list.map((w) => w.n);
  let best: { id: string; at: number; used: number } | null = null;
  for (const [id, all] of DAYS)
    for (const p of all) for (let at = 0; at + p.length <= n.length; at++) if (p.every((w, i) => n[at + i] === w) && (!best || p.length > best.used)) best = { id, at, used: p.length };
  if (!best)
    for (let at = 0; at < n.length && !best; at++) {
      // "The last 30 days", "los últimos 7 días"
      if (/^(last|past|ultimos|ultimas)$/.test(n[at]!)) {
        const many = readNumber(n.slice(at + 1));
        const unit = many && n[at + 1 + many.used];
        const days = unit ? (/^(days?|dias?)$/.test(unit) ? 1 : /^(weeks?|semanas?)$/.test(unit) ? 7 : /^(months?|mes|meses)$/.test(unit) ? 30 : 0) : 0;
        if (many && days && many.value * days <= 730) best = { id: `last_${Math.max(1, Math.round(many.value * days))}_days`, at, used: many.used + 2 };
      }
      // "In October", "en octubre". "May" alone is also a verb.
      const month = Math.max(MONTHS.indexOf(n[at]!), MESES.indexOf(n[at]!)) + 1;
      if (month && (n[at] !== "may" || /^(in|of|during|for|since|last)$/.test(n[at - 1] ?? ""))) best = { id: `month_${month}`, at, used: 1 };
      const day = Math.max(WEEK.indexOf(n[at]!.replace(/s$/, "")), SEMANA.indexOf(n[at]!)) + 1;
      if (day) best = { id: `weekday_${day}`, at, used: 1 };
    }
  if (!best) return { rest: list };
  let from = best.at;
  // "Came in this month": that "in" belongs to the money.
  const kept = (i: number) =>
    (n[i] === "in" && /^(came|come|comes|coming|money|cash|brought|bring|took|take|goes|go)$/.test(n[i - 1] ?? "")) || (n[i] === "on" && /^(is|whats|going)$/.test(n[i - 1] ?? ""));
  while (from > 0 && /^(in|on|for|of|from|during|at|this|en|de|del|para|durante|el|los|la|las|por)$/.test(n[from - 1]!) && !kept(from - 1)) from--;
  return { period: best.id, rest: [...list.slice(0, from), ...list.slice(best.at + best.used)] };
}

/* ------------------------------------------------------------------ what about */

/** The first line that fits wins, so the special ones come first. Without accents, as the words are compared. */
const TOPICS: Array<[About, RegExp]> = (
  [
    [
      "best",
      "best customers?,best clients?,top customers?,top clients?,top \\w+ customers,biggest customers?,biggest clients?,largest customers?,most valuable customers?,who (?:bought|paid|spent|pays|spends|buys)(?: us| me)?(?: the)? most,(?:customers?|clients?) (?:who|that) (?:bought|paid|spent)(?: us| me)?(?: the)? most,mejor(?:es)? clientes?,mayor(?:es)? clientes?,clientes? mas (?:importantes?|grandes?|valiosos?),quien(?:es)?(?: nos| me)? (?:compro|compraron|pago|pagaron|paga|pagan|gasto|compra) mas",
    ],
    [
      "overdue",
      "(?:what|whats|which|anything|something|how much) (?:is |are |else is )?(?:overdue|late|past due|behind),(?:que|algo|cual(?:es)?) (?:es |esta |estan |hay |tengo |tenemos )?(?:vencid[oa]s?|atrasad[oa]s?),(?:overdue|late|past due) (?:invoices?|payments?|bills?|balances?|money),invoices? (?:that |which )?(?:are |is )?(?:overdue|late|past due),(?:money |amount |balance )(?:is |that is )?overdue,(?:who|customers?|clients?) (?:is|are) (?:late|overdue|behind)(?: on payments?| with payments?| paying)?,facturas? (?:que )?(?:estan |esta |hay |tengo |tenemos )?(?:vencidas?|atrasadas?),vencidas,quien(?:es)? (?:esta|estan) (?:atrasados?|atrasadas?|vencidos?)",
    ],
    [
      "owed",
      "who(?: else| still| all)* (?:owes?|hasnt paid|havent paid|has not paid|have not paid|didnt pay|did not pay|needs to pay|need to pay),(?:owes?|owed|owing)(?: to)?(?: us| me)?,(?:unpaid|outstanding|open) (?:invoices?|balances?|bills?|money|payments?),invoices? (?:that |which )?(?:are |is )?(?:unpaid|outstanding|not paid|still open|open),how much is (?:still )?(?:unpaid|open),outstanding,receivables?,to collect,left to collect,quien(?:es)?(?: todavia| aun)?(?: me| nos)? deben?,(?:me|nos) deben?,deben?,no(?: me| nos)? ha(?:n)? pagado,por cobrar,sin cobrar,facturas? (?:que )?(?:estan |esta |hay |tengo |tenemos )?(?:sin pagar|pendientes?|abiertas?|no pagadas?|por pagar|impagas?)",
    ],
    ["profit", "profits?,profitable,net income,left over,bottom line,margins?,make a profit,made a profit,ganancias?,utilidad(?:es)?,beneficios?,margen(?:es)?,rentabilidad"],
    ["spent", "spend,spent,spending,expenses?,(?:our|my|the|total) costs,costs,went out,go out,gastos?,gastado,gastamos,gaste,gastaron,gastando,egresos,salio,salieron"],
    [
      "received",
      "received?,receive,collect(?:ed)?,collections?,came in,come in,comes in,coming in,brought in,bring in,took in,take in,payments?,paid,pay,pays,income,earn(?:ed|ings)?,cash in,money in,deposits?,(?:did|have|do|had) (?:we|i|you) (?:make|made|get|got),(?:we|i) (?:make|made),how much (?:money )?(?:we|i) (?:have )?(?:got|get),recibi(?:mos|do|o|eron)?,cobr(?:e|amos|ado|aron|os?),cobranza,entro,entraron,entrado,ingres(?:o|os|aron|ado),pagos?,(?:me|nos) pagaron,(?:me|nos) pago,pagaron,pago,ganamos,gane,ganado",
    ],
    ["invoiced", "invoiced,billed,bill,sales,sold,sell,revenue,turnover,invoices?,factur(?:e|amos|ado|aron|a|as|acion),ventas?,vendi(?:mos|do|o|eron)?"],
    ["leads", "leads?,prospects?,inquir(?:y|ies),enquir(?:y|ies),prospectos?,interesados?,clientes? potencial(?:es)?"],
    ["appointments", "appointments?,meetings?,visits?,bookings?,calendar,schedule,scheduled,agenda,citas?,reunion(?:es)?,visitas?,calendario,programad[oa]s?"],
    ["tasks", "tasks?,to ?dos?,to do list,tareas?"],
    ["estimates", "estimates?,quotes?,quotations?,proposals?,bids?,presupuestos?,estimados?,cotizacion(?:es)?,propuestas?"],
    ["tickets", "support tickets?,support requests?,solicitud(?:es)? de soporte,tickets? de soporte,tickets?"],
    ["projects", "projects?,jobs?,job sites?,proyectos?,obras?,trabajos?"],
    ["tasks", "pendientes?,pending,(?:what|whats|anything) (?:is |are )?(?:due|left)"],
    ["customers", "customers?,clients?,clientes?"],
  ] as const
).map(([about, text]) => [about, new RegExp(`(?<= )(?:${text.replace(/,/g, "|")})(?= )`)]);

const whole = (text: string) => new RegExp(`^(?:${text.replace(/\s*,\s*/g, "|")})$`);
/** "Good morning, what do I have today?" */
const HELLO = /^(?:(?:(?:good )?(?:morning|afternoon|evening)|hello|hi|hey|buenos dias|buenas tardes|buenas noches|buenas|hola) )+(?=\S)/;
const GIVE = "(?:(?:show|give|tell) me |let me see |let me hear |i want |i need |dame |dime |quiero |muestrame |necesito )?";
/** "How is my day?", without the words for the day itself. */
const DAY = whole(
  `(?:how|hows|whats|what) (?:is |are |does |do |will |s )?(?:my|the|our) day(?: look| looking| going| like| be| going to be| so far)*,how is it looking,${GIVE}(?:my|the) day,${GIVE}(?:the|my) plan(?: for)?,(?:what is|whats) (?:my|the) plan(?: for)?,` +
    "(?:what|anything) (?:do|have) (?:i|we)(?: have| got| need to do| to do| on| planned)*,(?:what is|whats|is there anything|anything|is anything) (?:on|going on|happening|up|planned|there|there to do|to do)(?: for)?," +
    "what should i do,what needs doing,what needs to be done,what needs (?:my|our) attention,anything (?:that needs|needing) (?:my|our) attention,brief me,briefing,(?:the |my |a )?(?:daily|morning) (?:briefing|summary|update)," +
    `${GIVE}(?:a |the |my )?(?:quick )?(?:summary|update|briefing)(?: of (?:my|the) day| for)?,summarize (?:my|the) day,catch me up,fill me in,bring me up to date,bring me up to speed,update me,whats new,what is new,anything new,any news,what did i miss,` +
    "como (?:va|esta|pinta|se ve|viene|sera)(?: mi| el)? dia,como esta mi agenda,mi dia,(?:que|algo) (?:tengo|tenemos|hay)(?: que hacer| para hacer| por hacer| pendiente| programado)?(?: para)?,que hago,que debo hacer,que me toca,que toca,que hay que hacer," +
    `(?:cual es )?(?:el|mi) plan(?: de| para)?,${GIVE}(?:un |el |mi )?resumen(?: rapido)?(?: del dia| de mi dia| de)?,ponme al (?:dia|corriente|tanto),actualizame,que hay de nuevo,que novedades(?: hay| tengo)?,(?:hay |tengo )?(?:novedades|alguna novedad|algo nuevo),que me perdi`,
);
/** Without "today" these alone are about the day. "What do I have?" can be about anything. */
const DAY_ALONE =
  /\bday\b|\bdia\b|\bplan\b|brief|summar|catch me|fill me|up to|update|\bnew\b|\bnews\b|did i miss|should i do|needs|resumen|corriente|tanto|noved|nuevo|actualizame|toca|debo hacer|que hacer|me perdi/;
const BUSINESS = whole(
  `${GIVE}(?:how|hows) (?:is |are |was |were |did |have |has )?(?:(?:the |our |my )?(?:business|company|firm|shop|numbers)|we|i|things|money)(?: doing| going| do| been doing| been| looking| run| running)*,how is everything(?: going)?,(?:how much|what) money (?:(?:do )?(?:we|i) have|have (?:we|i))(?: got)?(?: in the bank| now| left)?,cuanto dinero (?:tenemos|tengo|hay)(?: en el banco| ahora)?,` +
    `${GIVE}(?:how is|hows) (?:business|the business) (?:doing |going )?(?:so far|lately),${GIVE}(?:(?:what are|what were|whats|what is|cuales son|cuales fueron) )?(?:my |our |the |los |las |mis |nuestros )*(?:business )?(?:numbers|figures|results|numeros|cifras|resultados)(?: for| of| de| del)?,` +
    "como (?:va|esta|estuvo|anda|marcha|le va a|fue|le fue a) (?:el |la |mi |nuestro |nuestra )?(?:negocio|empresa|compania),como (?:vamos|estamos|andamos|nos va|nos fue|nos esta yendo|me fue|me va|van las cosas|va todo)",
);
/** "How was yesterday?", "what happened last week?": only with the days it is about. */
const HAPPENED = whole("how was,how did go,how was it,what happened,what did we do,how did we do,como estuvo,como fue,como nos fue,como me fue,que paso,que hicimos");

/** A question, not an order. */
const ASKS =
  /^ (?:how many|how much|how|hows|what|whats|which|who|whos|when|whens|did|do|does|have|has|had|is|are|was|were|any|anyone|anybody|total|number of|count|tell me|give me|say|cuant[oa]s?|que|quien|quienes|cual|cuales|cuando|hay|tengo|tenemos|tiene|tienen|hubo|ha|han|hemos|dime|dame|cuentame|numero de|cantidad de|como|el total|la cantidad|a cuanto) /;
/** They want to see it: the answer comes with a table. "Open" always means the page. */
const SHOWS = /^ (?:display|list|view|see|show|show me|check|look at|muestra|muestrame|mostrar|ver|ensename|lista|revisa|checa) /;
/** An order that has the name of a topic in it. */
const ORDER =
  /^ (?:open|go|take|bring|pull|find|search|look for|send|create|add|make|delete|remove|write|record|log|register|put|set|change|update|mark|pay|call|email|convert|print|export|new(?= (?!\w+s ))|(?:schedule|book|agenda) (?:a|an|another|the|it|with|me|un|una|otra|otro|al?|con)|abre|abrir|ve|ir|llevame|busca|crea|agrega|anade|haz|envia|manda|borra|elimina|registra|programa|anota|apunta|pon|cambia|actualiza|marca|paga|llama|nuev[oa]|imprime|exporta)(?= |$)/;
/** "How do I make an estimate?" is for the help guide, "how much is a new roof" for nobody. */
const NOT_THIS =
  / (?:how (?:do|can|should|to|could|would)|como (?:(?:le|lo|la|les|los|las|me|te|se) )*(?:puedo|podemos|podria|se|debo|(?!estuvo|anduvo|quedo|termino|cerro|salio|ando|llevo|voy|vamos|resulto|empezo|mejoro|cambio)\w+o|\w+[aei]r(?:l[oae]s?|me|se)?)|why|por que|can i|can you|could|should|would|may i|puedo|puedes|podemos|podria|allowed|limit|minutes|hours|horas|minutos|times|veces|remind|recuerdame|(?:i|we) owe|debo|debemos|per|each|cada|applicants?|vendors?|suppliers?|proveedor(?:es)?|contracts?|contratos?|items?|price|precio|weather|clima) /;
/** States only a list can show: those questions open it. */
const STATES =
  / (?:draft|drafts|borrador(?:es)?|won|ganad[oa]s|lost|perdid[oa]s|junk|declined|rejected|rechazad[oa]s|accepted|approved|aceptad[oa]s|aprobad[oa]s|expired|expirad[oa]s|signed|firmad[oa]s|unsigned|paid invoices|facturas pagadas|partially|partly|parciales|recurring|recurrentes|billable|unassigned|assigned|asignad[oa]s|inactive|inactiv[oa]s|finish(?:ed)?|completed?|terminad[oa]s|terminamos|completad[oa]s|closed?|cerrad[oa]s|cerramos|cancell?(?:ed)?|cancelad[oa]s|urgent|urgentes|convert(?:ed)?|win|lose|ganamos (?:proyectos|clientes)) /;

const FILLERS = new Set(
  (
    "working work how many much next what whats which whose who whos when whens is are was were be been being do does did have has had having i we you they he she it its us me my mine our ours your the a an of in on at for from to by with there here any anyone anybody anything something tell show give get got gotten let know see check say so far right now currently actually exactly total totals number amount money cash dollars worth value new more all still yet that this these those please and or going come comes came coming up left made make makes making just only really altogether overall sum look looks looking like doing also again ok okay well then about already first last latest newest recent recently most ones one open active pending waiting current late overdue due customer customers client clients invoice invoices lead leads team everyone everybody people person persons together planned booked scheduled today list everything bring brought send sent issue issued create created write written add added start started begin began receive received receives running underway ongoing progress answer answers reply replies response respond customer's his her their theirs business company days job want need have take taken needs time so really " +
    "cuantos cuantas cuanto cuanta que quien quienes cual cuales cuando es son fue fueron era hay hubo tengo tenemos tiene tienen tenia he hemos ha han habia me nos mi mis nuestro nuestra nuestros nuestras su sus suyo el la los las lo le les un una unos unas de del en por para con a al y o se dime dame muestra muestrame cuentame quiero queremos saber ver necesito total totales numero cantidad monto suma dinero plata efectivo dolares valor nuevo nueva nuevos nuevas mas todo toda todos todas todavia aun ya ahora mismo hasta esta estan estamos este esto eso esa ese va van vamos como ido algun alguna algunos algunas alguien algo ultimo ultima ultimos primero primera proxima proximas proximo proximos siguiente reciente recientes abiertos abiertas abierto abierta activos activas activo pendiente pendientes esperando espera atrasados atrasadas atrasado atrasada vencidos vencidas cliente clientes factura facturas equipo gente personas entre llegaron llego llegado entraron entro hicimos hecho enviamos enviado mandamos creamos creado empezamos iniciamos recibimos recibido favor aqui programado programada programados programadas agendado agendada marcha curso respuesta respuestas contestar responder negocio empresa trabajo dia dias hora sido"
  ).split(/\s+/),
);
const MOST =
  /^(?:big|bigger|biggest|large|larger|largest|high|higher|highest|main|top|major|costliest|expensive|mayor(?:es)?|principal(?:es)?|grandes?|altos?|car[oa]s?|category|categories|categoria|categorias|kind|type|tipo)$/;
const LAST = / (?:last|latest|newest|most recent|ultim[oa]|mas recientes?) /;
/** "Latest lead": a question without a question word. "Latest invoices" are a list. */
const NEWEST =
  /^ (?:(?:the|my|our|el|la|mi|nuestro) )?(?:(?:latest|newest|most recent) (?:lead|prospect|customer|client)|(?:prospecto|cliente|lead) mas (?:reciente|nuevo)|(?:ventas|ingresos|gastos) totales) $/;
const LATE = / (?:late|overdue|past due|behind|atrasad[oa]s?|vencid[oa]s?) /;
const TEAM = / (?:we|us|our|there|team|everyone|everybody|altogether|tenemos|hay|equipo|nuestr[oa]s|entre todos) /;
const MUCH = / (?:how much|cuanto|cuanta|total|sum|amount|monto|suma|value|worth) /;
const LOOSE = /\bin$|\bma[dk]e$|^entr|^gan/;
/** "And yesterday?", "what about expenses?" */
const ALSO =
  /^ (?:(?:ok|okay|and|so|now|then|y|ahora|entonces) )*(?:what about|how about|and|y|que tal|que hay de|que pasa con|y que|tell me about|same for|the same for|lo mismo para|lo mismo de|for|para) /;
/** "Morgan already paid?", "¿Morgan ya pagó?" */
const PAID = /^ (.+?) (?:already|has|have|ya|ha|ya ha) (?:paid|pago|pagado)(?: (?:us|me|yet|nos|ya))* $/;
/** These can be about one customer; expenses can be about gas. */
const NAMED: About[] = ["owed", "overdue", "received", "invoiced", "projects", "appointments", "estimates", "spent"];
/** Money without a day is about this month, the best customer about this year. */
const USUAL: Partial<Record<About, string>> = { received: "this_month", spent: "this_month", profit: "this_month", business: "this_month", best: "this_year" };

const SPANISH =
  / (?:cuant[oa]s?|que|quien|quienes|cual|cuando|hay|tengo|tenemos|dime|dame|como|el|la|los|las|de|del|mi|mis|nuestr[oa]s?|hoy|ayer|manana|semana|mes|ano|gastos?|ventas?|clientes?|facturas?|prospectos?|citas?|tareas?|proyectos?|pagos?|deben?|y|resumen|dia|novedades|negocio|ganancias?|numeros|ya) /;
const ENGLISH =
  / (?:how|what|whats|who|when|did|do|does|have|is|are|was|the|my|our|today|yesterday|tomorrow|week|month|year|and|about|sales|expenses|leads|owes?|day|business|profit|numbers|already) /;
export const askedIn = (text: string, fallback: Lang): Lang => {
  const es = SPANISH.test(text);
  return es === ENGLISH.test(text) ? fallback : es ? "es" : "en";
};

/** In front of a question: "could you tell me…", "quiero saber…". */
const INTRO = phrases(
  "tell me,tell us,let me know,let us know,do you know,i want to know,i need to know,i would like to know,id like to know,can you tell me,could you tell me,would you tell me,will you tell me,i was wondering,quick question,question,one question," +
    "me puedes decir,puedes decirme,puedes decir,me podrias decir,podrias decirme,me puede decir,puede decirme,podria decirme,quiero saber,quisiera saber,queremos saber,necesito saber,me gustaria saber,dime,dinos,digame,sabes,me dices,me cuentas,cuentame,a ver,una pregunta,pregunta,decir,decirme,contar,contarme,saber",
);
/** `clear`: it starts like a question, so it is one also while a form is open. */
export type Asked = { ask: Ask; lang: Lang; clear: boolean };
/** What is asked, or null when it is no question about the business. `before`: the last one, for "and yesterday?". */
export function readQuestion(said: Word[], lang: Lang, before: Ask | null = null): Asked | null {
  if (!said.length || said.length > 24) return null;
  const spoken = askedIn(` ${said.map((w) => w.n).join(" ")} `, lang);
  const politely = ASKS.test(` ${said.map((w) => w.n).join(" ")} `);
  for (let intro = true; intro;) {
    const p = INTRO.find((x) => x.length < said.length && x.every((w, i) => said[i]!.n === w) && said[x.length]!.n !== "about");
    if (p) said = said.slice(p.length);
    intro = p !== undefined;
  }
  const all = ` ${said.map((w) => w.n).join(" ")} `;
  // "What is Parker's phone number?", and after another question about Parker "and their e-mail?".
  const reach = readReach(
    said,
    (name) => name.every((w) => FILLERS.has(w.n) || isSmall(w.n)) || TOPICS.some(([, words]) => words.test(` ${name.map((w) => w.n).join(" ")} `)),
    (name) => takePeriod(name).period !== undefined,
  );
  const known = reach && !reach.name && before?.name && before.about !== "spent" ? before : null;
  if (reach && (reach.name || known))
    return {
      ask: {
        about: "contact",
        name: reach.name ?? known?.name,
        ...(known?.id ? { id: known.id } : {}),
        ...(known?.kind ? { kind: known.kind } : {}),
        ...(reach.what ? { what: reach.what } : {}),
        ...(reach.call ? { call: true } : {}),
      },
      lang: spoken,
      clear: politely || reach.clear,
    };
  if (reach) return null;
  const { period, rest } = takePeriod(said);
  const text = ` ${rest.map((w) => w.n).join(" ")} `;
  const clear = politely || ASKS.test(all) || NEWEST.test(all);
  const done = (ask: Ask): Asked => ({ ask: Object.fromEntries(Object.entries(ask).filter(([, v]) => v !== undefined && v !== false)) as Ask, lang: spoken, clear });

  // "How is my day?", "what do I have today?". Other days are about the calendar.
  const bare = text.trim().replace(HELLO, "");
  const past = period !== undefined && !/^(next_|tomorrow|weekday)/.test(period);
  if (DAY.test(bare) && (period || DAY_ALONE.test(bare)))
    return done(
      !period || period === "today" ? { about: "day" } : /^(this|last)_(month|year)$|^last_week$|^yesterday$|^month_/.test(period) ? { about: "business", period } : { about: "appointments", period },
    );
  if (BUSINESS.test(bare) || (past && HAPPENED.test(bare))) return done({ about: "business", period: past ? period : USUAL.business });
  // "And yesterday?" after another question.
  if (before && period && rest.length <= 4 && rest.every((w) => /^(and|what|how|about|same|then|now|ok|okay|so|y|que|tal|pasa|con|hay|ahora|entonces|lo|mismo)$/.test(w.n) || isSmall(w.n)))
    return done({ ...before, period, last: undefined, ...(before.about === "day" ? { about: "business" as const } : {}) });

  if (ORDER.test(all) || NOT_THIS.test(all) || STATES.test(all)) return null;
  // "Morgan already paid?"
  const payer = PAID.exec(text)?.[1]?.split(" ") ?? [];
  if (payer.length && payer.length <= 3 && !payer.some((w) => FILLERS.has(w) || isSmall(w))) return done({ about: "received", period, name: say(rest.slice(0, payer.length)) });

  const hits = TOPICS.map(([about, words]) => ({ about, at: words.exec(text) })).filter((x) => x.at);
  // "How much came in and how much went out?"
  if (/ (?:and|y) /.test(text) && ["received", "spent"].every((about) => hits.some((x) => x.about === about))) return done({ about: "profit", period: period ?? USUAL.profit });
  // "How many leads came in", "how many sales did we make": what came in is said, too.
  const hit = hits[1] && hits[0]!.about === "received" && LOOSE.test(hits[0]!.at![0]) ? hits[1] : hits[0];
  if (!hit?.at) return null;
  const { about } = hit;
  const also = ALSO.test(all);
  const who = / (?:who|quien(?:es)?) /.test(all);
  const sure =
    (about === "best" || about === "profit" || ((about === "owed" || about === "overdue") && (who || /\b(?:owe[sd]?|owing|deben?)\b/.test(hit.at[0])))) && !/ (?:page|list|pagina|lista) /.test(all);
  // "Show me who owes me", "show me this month's sales": the answer has the list with it. "Show me the leads" is a page.
  const shows = SHOWS.test(all) && !/ (?:how many|how much|cuant[oa]s?) /.test(all);
  if (shows && !sure && !(period && ["received", "invoiced", "spent", "appointments"].includes(about))) return null;
  if (!shows && !clear && !sure && !period && !(also && before)) return null;

  const left = [...text.slice(0, hit.at.index).split(" "), ...text.slice(hit.at.index + hit.at[0].length).split(" ")];
  // "What is my biggest expense?" is what most of it went to: that is said with it.
  const most =
    about === "spent" && / (?:big|bigger|biggest|large|larger|largest|high|higher|highest|main|top|major|costliest|expensive|mayor(?:es)?|principal(?:es)?|grandes?|altos?|car[oa]s?) /.test(text);
  let more = rest.filter((w) => left.includes(w.n) && !FILLERS.has(w.n) && !isSmall(w.n) && !(most && MOST.test(w.n)));
  // "How much did we spend on gas?" Before that only names count: "how much did John spend" is no category.
  if (about === "spent" && more.length) {
    const on = rest.findIndex((w, i) => i > 0 && /^(on|for|en|de)$/.test(w.n) && rest[i + 1] === more[0]);
    if (on < 0) return null;
    more = rest.slice(rest.indexOf(more[0]!)).filter((w) => more.includes(w));
  }
  if (more.length > 3 || (more.length && (!NAMED.includes(about) || more.some((w) => /^[\d$]/.test(w.n))))) return null;
  // Without a question word only the topic and the days count: "call Peter about the invoice tomorrow" is an order.
  if (more.length && !clear && !shows && !sure && !also) return null;
  const name = more.length ? say(more) : undefined;
  const much = MUCH.test(all);
  const last = LAST.test(` ${left.join(" ")} `) && !["best", "owed", "overdue", "profit", "spent", "tasks", "projects"].includes(about);
  const kept = also && before?.period && !["owed", "overdue", "best", "tasks", "projects", "tickets", "estimates"].includes(about) ? before.period : undefined;
  return done({
    about,
    period:
      period ??
      kept ??
      (last || (name && about !== "spent")
        ? undefined
        : /^(leads|customers)$/.test(about) && / (?:new|nuev[oa]s?) /.test(all)
          ? "this_week"
          : about === "invoiced" && much
            ? "this_month"
            : USUAL[about]),
    name,
    much: much || undefined,
    last,
    late: (LATE.test(all) && ["tasks", "projects"].includes(about)) || undefined,
    team: (about === "tasks" && TEAM.test(all)) || undefined,
  });
}

/** "And Parker?" after "how much does Morgan owe me?". Only when the words mean nothing else. */
export function sameFor(said: Word[], lang: Lang, before: Ask | null): Asked | null {
  const text = ` ${said.map((w) => w.n).join(" ")} `;
  const also = ALSO.exec(text);
  if (!before || !also || / tell me /.test(also[0]) || !(before.name || before.about === "spent")) return null;
  const words = said.slice(also[0].trim().split(" ").length).filter((w) => !isSmall(w.n) && !/^(on|for|en|de)$/.test(w.n));
  return words.length && words.length <= 3 && !words.some((w) => FILLERS.has(w.n))
    ? { ask: { ...before, id: undefined, kind: undefined, name: say(words) }, lang: askedIn(text, lang), clear: false }
    : null;
}

const FOR: Array<[RegExp, string]> = [
  [/^(gas|gasoline|fuel|diesel|gasolina|combustible)$/, "fuel|gas"],
  [/^material(es)?$/, "material"],
  [/^(herramientas?|tools?)$/, "tool"],
  [/^(permisos?|permits?)$/, "permit"],
  [/^(seguros?|insurance)$/, "insurance"],
  [/^(publicidad|anuncios?|mercadeo|ads|advertising)$/, "marketing|advert|ads"],
  [/^(renta|alquiler|rent)$/, "rent"],
  [/^(comidas?|almuerzos?|food|meals?|lunch)$/, "food|meal|lunch"],
  [/^(oficina|office)$/, "office"],
  [/^(subcontratistas?|subs|subcontractors?)$/, "subcontract"],
  [/^(equipos?|maquinaria|equipment)$/, "equipment"],
  [/^(vehiculos?|camion(es)?|camionetas?|trucks?|vehicles?)$/, "vehicle|truck"],
  [/^(telefonos?|phones?)$/, "phone"],
  [/^(viajes?|travel|trips?)$/, "travel|trip"],
];
/** What to look for: "gasolina" is written "fuel" in most books. */
export const lookFor = (ask: Ask): string | undefined => {
  if (ask.about !== "spent" || !ask.name) return ask.name;
  const said = plain(ask.name);
  return [...new Set([ask.name, ...FOR.filter(([word]) => word.test(said)).flatMap(([, names]) => names.split("|"))])].join("|");
};

/* ------------------------------------------------------------------ the answer in words */

export type Where = {
  /** The page of one record. */ record: (kind: string, id: number | string) => string | undefined;
  /** The page with all of them. */ list: (ask: Ask, figures: Figures) => string | undefined;
  /** The company's clock. */ zone?: string;
  /** The CRM's own words in that language, such as the names of expense categories. */ called?: (name: string, lang: Lang) => string;
};
export type Told = {
  line: string;
  card?: Card;
  /** Several customers fit the name: which one? */ which?: Array<{ title: string; ask: Ask }>;
  /** No customer has this name. */ nobody?: boolean;
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const round = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
/** As people say it: no cents on large amounts. The table has them. */
const money = (cents: number) => (Math.abs(cents) >= 100_000 || cents % 100 === 0 ? round : usd).format(cents / 100);
const num = (n: number) => n.toLocaleString("en-US");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function dayOf(at: string, zone?: string): string {
  // "2026-12-05" is a day, everything longer a moment.
  return at.length <= 10 ? at : new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}
/** "today", "on Tuesday", "on January 5"; "hoy", "el martes", "el 5 de enero". */
function onDay(at: string, lang: Lang, now: Date, zone?: string): string {
  const day = dayOf(at, zone);
  const today = dayOf(now.toISOString(), zone);
  const apart = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (apart === 0) return lang === "es" ? "hoy" : "today";
  if (apart === 1) return lang === "es" ? "mañana" : "tomorrow";
  if (apart === -1) return lang === "es" ? "ayer" : "yesterday";
  const date = new Date(`${day}T12:00:00Z`);
  const year = day.slice(0, 4) !== today.slice(0, 4) && Math.abs(apart) > 90 ? ({ year: "numeric" } as const) : {};
  const told = new Intl.DateTimeFormat(
    lang === "es" ? "es-US" : "en-US",
    apart > 0 && apart < 7 ? { timeZone: "UTC", weekday: "long" } : { timeZone: "UTC", month: "long", day: "numeric", ...year },
  ).format(date);
  return lang === "es" ? `el ${told}` : `on ${told}`;
}
/** "at 9 AM", "at 2:30 PM"; "a las 9 de la mañana". */
function atTime(at: string, lang: Lang, zone?: string): string {
  if (at.length <= 10) return "";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  const hour = Number(parts.find((p) => p.type === "hour")!.value);
  const minute = parts.find((p) => p.type === "minute")!.value;
  const twelve = hour % 12 || 12;
  const clock = minute === "00" ? String(twelve) : `${twelve}:${minute}`;
  if (lang === "en") return `at ${clock} ${hour < 12 ? "AM" : "PM"}`;
  return `${twelve === 1 ? "a la" : "a las"} ${clock} ${hour < 12 ? "de la mañana" : hour < 19 ? "de la tarde" : "de la noche"}`;
}

const clock = (at: string, lang: Lang, zone?: string) => new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(new Date(at));

const month = (n: number, lang: Lang) => new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, n - 1, 15)));
const weekday = (n: number, lang: Lang) => new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 5, n)));
const PERIODS: Record<string, [en: string, es: string]> = {
  today: ["today", "hoy"],
  yesterday: ["yesterday", "ayer"],
  tomorrow: ["tomorrow", "mañana"],
  this_week: ["this week", "esta semana"],
  last_week: ["last week", "la semana pasada"],
  next_week: ["next week", "la próxima semana"],
  this_month: ["this month", "este mes"],
  last_month: ["last month", "el mes pasado"],
  next_month: ["next month", "el próximo mes"],
  this_year: ["this year", "este año"],
  last_year: ["last year", "el año pasado"],
};
export function periodName(period: string | undefined, lang: Lang): string {
  if (!period) return "";
  const known = PERIODS[period];
  if (known) return known[lang === "es" ? 1 : 0];
  const n = Number(/\d+/.exec(period)?.[0]);
  if (period.startsWith("last_")) return lang === "es" ? `en los últimos ${n} días` : `in the last ${n} days`;
  if (period.startsWith("month_")) return lang === "es" ? `en ${month(n, lang)}` : `in ${month(n, lang)}`;
  return lang === "es" ? `el ${weekday(n, lang)}` : `on ${weekday(n, lang)}`;
}
/** What it is compared with. The days that are still running are compared with the same part of the time before. */
const BEFORE: Record<string, [en: string, es: string]> = {
  yesterday: ["the day before", "el día anterior"],
  this_week: ["at this point last week", "a estas alturas de la semana pasada"],
  last_week: ["the week before", "la semana anterior"],
  this_month: ["at this point last month", "a estas alturas del mes pasado"],
  last_month: ["the month before", "el mes anterior"],
  this_year: ["at this point last year", "a estas alturas del año pasado"],
  last_year: ["the year before", "el año anterior"],
};

/** "That is $1,200 more than at this point last month." */
function compared(now: number, before: number | undefined, period: string | undefined, lang: Lang, show: (n: number) => string): string {
  if (before === undefined || !period || (!before && !now)) return "";
  const es = lang === "es";
  if (period === "today") return before ? (es ? ` Ayer: ${show(before)}.` : ` Yesterday it was ${show(before)}.`) : "";
  const than = (BEFORE[period] ?? (/^month_/.test(period) ? BEFORE.last_month : undefined))?.[es ? 1 : 0];
  if (!than || !before) return "";
  const apart = now - before;
  if (Math.abs(apart) < before * 0.02) return es ? ` Casi lo mismo que ${than}.` : ` That is about the same as ${than}.`;
  if (!now) return es ? ` ${capital(than)} ${period.startsWith("this") ? "iban" : "fueron"} ${show(before)}.` : ` ${capital(than)} it was ${show(before)}.`;
  return es ? ` Son ${show(Math.abs(apart))} ${apart > 0 ? "más" : "menos"} que ${than}.` : ` That is ${show(Math.abs(apart))} ${apart > 0 ? "more" : "less"} than ${than}.`;
}
const and = (list: string[], lang: Lang) =>
  list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} ${lang === "es" ? (/^h?i(?!e)/i.test(list.at(-1)!) ? "e" : "y") : "and"} ${list.at(-1)}`;
/** By the clock of the person who is spoken to; the company can be in another time zone. */
export const hello = (lang: Lang, now: Date) => {
  const hour = now.getHours();
  return lang === "es" ? (hour < 12 ? "¡Buenos días!" : hour < 19 ? "¡Buenas tardes!" : "¡Buenas noches!") : hour < 12 ? "Good morning!" : hour < 18 ? "Good afternoon!" : "Good evening!";
};

/** Where a lead is from. Its phone number is for the eyes. */
const place = ({ detail }: Figure) => (detail && !/\d{3}/.test(detail) ? `, ${detail}` : "");
type Tell = (f: Figures, ask: Ask, p: string, now: Date, zone?: string) => string;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const nextOf = (f: Figures, now: Date) => f.rows.find((r) => r.at && Date.parse(r.at) >= now.getTime() - 60_000);

const EN: Record<Exclude<About, "day" | "business" | "contact">, Tell> = {
  leads(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `The latest lead is ${first.title}${place(first)}. It came in ${onDay(first.at!, "en", now, zone)}.` : "There are no leads yet.";
    if (!p)
      return f.count
        ? `You have ${num(f.count)} ${plural(f.count, "lead", "leads")}${f.open !== undefined ? (f.open === f.count ? ", all of them still open" : `, ${num(f.open)} of them still open`) : ""}. The latest is ${first!.title}.`
        : "There are no leads yet.";
    if (!f.count) return `No new leads ${p}.${compared(0, f.before?.count, ask.period, "en", num)}`;
    if (f.count === 1) return `One new lead ${p}: ${first!.title}${place(first!)}.`;
    return `You got ${num(f.count)} new leads ${p}. The latest is ${first!.title}.${compared(f.count, f.before?.count, ask.period, "en", num)}`;
  },
  customers(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `Your newest customer is ${first.title}, added ${onDay(first.at!, "en", now, zone)}.` : "There are no customers yet.";
    if (!p) return f.count ? `You have ${num(f.count)} ${plural(f.count, "customer", "customers")}. The newest is ${first!.title}.` : "There are no customers yet.";
    if (!f.count) return `No new customers ${p}.`;
    return f.count === 1
      ? `One new customer ${p}: ${first!.title}.`
      : `You got ${num(f.count)} new customers ${p}. The newest is ${first!.title}.${compared(f.count, f.before?.count, ask.period, "en", num)}`;
  },
  received(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `The last payment is ${money(first.cents ?? 0)} from ${first.title}, ${onDay(first.at!, "en", now, zone)}.` : "There are no payments yet.";
    if (ask.name && f.count === 1) return `${ask.name} paid ${money(f.cents!)} ${onDay(first!.at!, "en", now, zone)}.`;
    if (ask.name)
      return f.count
        ? `${ask.name} paid ${money(f.cents!)}${p ? ` ${p}` : " in all"}, in ${num(f.count)} payments. The last one was ${onDay(first!.at!, "en", now, zone)}.`
        : `I see no payment from ${ask.name}${p ? ` ${p}` : ""}.`;
    if (!f.count) return `No money came in ${p || "yet"}.${compared(0, f.before?.cents, ask.period, "en", money)}`;
    const from = f.count === 1 ? `from ${first!.title}` : `from ${num(f.count)} payments`;
    return `${capital(money(f.cents!))} came in ${p}, ${from}.${compared(f.cents!, f.before?.cents, ask.period, "en", money)}`;
  },
  invoiced(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `The last invoice is ${first.detail} for ${first.title}, ${money(first.cents ?? 0)}, ${onDay(first.at!, "en", now, zone)}.` : "There are no invoices yet.";
    if (ask.name)
      return f.count ? `${ask.name} has ${num(f.count)} ${plural(f.count, "invoice", "invoices")}${p ? ` ${p}` : ""}, for ${money(f.cents!)}.` : `I see no invoice for ${ask.name}${p ? ` ${p}` : ""}.`;
    if (!p) return f.count ? `You have ${num(f.count)} ${plural(f.count, "invoice", "invoices")} in all, worth ${money(f.cents!)}.` : "There are no invoices yet.";
    if (!f.count) return `Nothing was invoiced ${p}.${compared(0, f.before?.cents, ask.period, "en", money)}`;
    return `You invoiced ${money(f.cents!)} ${p}, on ${num(f.count)} ${plural(f.count, "invoice", "invoices")}.${compared(f.cents!, f.before?.cents, ask.period, "en", money)}`;
  },
  owed(f, ask) {
    const [first] = f.rows;
    if (ask.name)
      return f.count
        ? `${ask.name} owes you ${money(f.cents!)} on ${num(f.count)} ${plural(f.count, "invoice", "invoices")}.${f.late ? (f.late === f.count ? " All of it is overdue." : ` ${money(f.late_cents!)} of it is overdue.`) : ""}`
        : `${ask.name} owes you nothing right now.`;
    if (!f.count) return "Nobody owes you money right now.";
    const late = f.late
      ? ` ${f.late === f.count ? "All of them are" : f.late === 1 ? "One is" : `${num(f.late)} are`} overdue${f.late === f.count ? "" : `, for ${money(f.late_cents!)}`}.`
      : " Nothing is overdue.";
    return `Customers owe you ${money(f.cents!)} on ${num(f.count)} ${plural(f.count, "invoice", "invoices")}.${late}${f.rows.length > 1 ? ` The largest part is from ${first!.title}, ${money(first!.cents ?? 0)}.` : ""}`;
  },
  overdue(f, ask) {
    const [first] = f.rows;
    if (!f.count) return ask.name ? `${ask.name} has no overdue invoice.` : "No invoice is overdue. Nice.";
    if (ask.name) return `${ask.name} has ${num(f.count)} overdue ${plural(f.count, "invoice", "invoices")}, for ${money(f.cents!)}.`;
    if (f.count === 1) return `One invoice is overdue: ${first!.title}, ${money(first!.cents ?? 0)}.`;
    return `${num(f.count)} invoices are overdue, for ${money(f.cents!)} together. The largest is from ${first!.title}, ${money(first!.cents ?? 0)}.`;
  },
  spent(f, ask, p) {
    const [first] = f.rows;
    if (ask.name)
      return f.count
        ? `You spent ${money(f.cents!)} on ${ask.name}${p ? ` ${p}` : ""}, in ${num(f.count)} ${plural(f.count, "expense", "expenses")}.${compared(f.cents!, f.before?.cents, ask.period, "en", money)}`
        : `I see no expenses for ${ask.name}${p ? ` ${p}` : ""}.`;
    if (!f.count) return `${p ? `You had no expenses ${p}` : "There are no expenses yet"}.${compared(0, f.before?.cents, ask.period, "en", money)}`;
    return `You spent ${money(f.cents!)} ${p || "in all"}.${f.rows.length > 1 ? ` Most of it went to ${first!.title.toLowerCase()}, ${money(first!.cents ?? 0)}.` : first ? ` All of it was ${first.title.toLowerCase()}.` : ""}${compared(f.cents!, f.before?.cents, ask.period, "en", money)}`;
  },
  profit(f, _ask, p) {
    if (!f.in_cents && !f.out_cents) return `Nothing came in and nothing went out ${p}.`;
    const end = f.cents! < 0 ? `That is ${money(-f.cents!)} more out than in.` : `That leaves ${money(f.cents!)}.`;
    return `${capital(p)} ${money(f.in_cents!)} came in and ${money(f.out_cents!)} went out. ${end}`;
  },
  estimates(f, ask) {
    const kind = f.proposals === f.count ? plural(f.count, "proposal", "proposals") : f.proposals ? "estimates and proposals" : plural(f.count, "estimate", "estimates");
    if (!f.count) return ask.name ? `Nothing is waiting for an answer from ${ask.name}.` : "No estimate or proposal is waiting for an answer.";
    return `${num(f.count)} ${kind} ${plural(f.count, "is", "are")} waiting for an answer, worth ${money(f.cents!)}. The latest is for ${f.rows[0]!.title}.`;
  },
  best(f, _ask, p) {
    const [first, ...more] = f.rows;
    if (!first) return `No customer has paid ${p} yet.`;
    return `Your best customer ${p} is ${first.title}, with ${money(first.cents ?? 0)}.${
      more.length
        ? ` ${plural(Math.min(2, more.length), "Next is", "Then come")} ${and(
            more.slice(0, 2).map((r) => r.title),
            "en",
          )}.`
        : ""
    }`;
  },
  appointments(f, ask, p, now, zone) {
    const next = nextOf(f, now) ?? (ask.period && f.rows[0]);
    const one = next && `${next.title}${next.detail && !next.title.includes(next.detail) ? `, with ${next.detail},` : ""}`;
    const when = next && `${ask.period && /^(today|yesterday|tomorrow|weekday)/.test(ask.period) ? "" : `${onDay(next.at!, "en", now, zone)} `}${atTime(next.at!, "en", zone)}`;
    if (!f.count) return ask.name ? `I see no appointment with ${ask.name}${p ? ` ${p}` : ""}.` : p ? `Nothing is planned ${p}.` : "Nothing is planned in the next weeks.";
    if (f.count === 1) return p ? `One appointment ${p}: ${one} ${when}.` : `Your next appointment is ${one} ${when}.`;
    return `You have ${num(f.count)} appointments ${p || "coming up"}.${next ? ` The ${f.rows[0] === next && ask.period !== "today" ? "first" : "next"} is ${one} ${when}.` : ""}`;
  },
  tasks(f, ask, p, now, zone) {
    const own = !ask.team;
    const n = ask.late ? f.late! : own ? f.count : f.team!;
    const [first] = f.rows;
    const team = own && !f.count && f.team ? ` The team has ${num(f.team)} open.` : "";
    if (!n) return ask.late ? "None of your tasks is overdue." : p ? `You have no tasks due ${p}.${team}` : own ? `You have no open tasks.${team}` : "There are no open tasks.";
    if (ask.late) return `${num(n)} of your tasks ${plural(n, "is", "are")} overdue. The oldest is ${first!.title}.`;
    if (p) return `${own ? "You have" : "There are"} ${num(n)} ${plural(n, "task", "tasks")} due ${p}.${own ? ` ${plural(n, "It is", "First up")}: ${first!.title}.` : ""}`;
    const due = own ? [f.late ? `${num(f.late)} ${plural(f.late, "is", "are")} overdue` : "", f.today ? `${num(f.today)} ${plural(f.today, "is", "are")} due today` : ""].filter(Boolean) : [];
    return `${own ? "You have" : "The team has"} ${num(n)} open ${plural(n, "task", "tasks")}.${due.length ? ` ${capital(and(due, "en"))}.` : ""}${own && first ? ` First up: ${first.title}${first.at ? `, due ${onDay(first.at, "en", now, zone)}` : ""}.` : ""}`;
  },
  projects(f, ask, p) {
    if (ask.late) return f.late ? `${num(f.late)} ${plural(f.late, "project is", "projects are")} past the deadline.` : "No project is past its deadline.";
    if (!f.count) return p ? `No new projects ${p}.` : ask.name ? `I see no open project for ${ask.name}.` : "No project is running right now.";
    if (p) return `${num(f.count)} new ${plural(f.count, "project", "projects")} ${p}. The latest is ${f.rows[0]!.title}.`;
    return `${ask.name ? `${ask.name} has` : "You have"} ${num(f.count)} ${plural(f.count, "project", "projects")} running.${f.late ? ` ${num(f.late)} ${plural(f.late, "is", "are")} past the deadline.` : ""} The last one worked on is ${f.rows[0]!.title}.`;
  },
  tickets(f, ask, p) {
    if (!f.count) return p ? `No new tickets ${p}.` : "No support ticket is open.";
    if (p) return `${num(f.count)} new support ${plural(f.count, "ticket", "tickets")} ${p}. The latest: ${f.rows[0]!.title}.`;
    return `${num(f.count)} support ${plural(f.count, "ticket is", "tickets are")} open. The latest: ${f.rows[0]!.title}.`;
  },
};

const ES: Record<Exclude<About, "day" | "business" | "contact">, Tell> = {
  leads(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `El último prospecto es ${first.title}${place(first)}. Llegó ${onDay(first.at!, "es", now, zone)}.` : "Todavía no hay prospectos.";
    if (!p)
      return f.count
        ? `Tienes ${num(f.count)} ${plural(f.count, "prospecto", "prospectos")}${f.open !== undefined ? (f.open === f.count ? ", todos abiertos" : `, ${num(f.open)} de ellos abiertos`) : ""}. El más reciente es ${first!.title}.`
        : "Todavía no hay prospectos.";
    if (!f.count) return `No hay prospectos nuevos ${p}.${compared(0, f.before?.count, ask.period, "es", num)}`;
    if (f.count === 1) return `Un prospecto nuevo ${p}: ${first!.title}${place(first!)}.`;
    return `Llegaron ${num(f.count)} prospectos nuevos ${p}. El más reciente es ${first!.title}.${compared(f.count, f.before?.count, ask.period, "es", num)}`;
  },
  customers(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `Tu cliente más nuevo es ${first.title}, desde ${onDay(first.at!, "es", now, zone)}.` : "Todavía no hay clientes.";
    if (!p) return f.count ? `Tienes ${num(f.count)} ${plural(f.count, "cliente", "clientes")}. El más nuevo es ${first!.title}.` : "Todavía no hay clientes.";
    if (!f.count) return `No hay clientes nuevos ${p}.`;
    return f.count === 1
      ? `Un cliente nuevo ${p}: ${first!.title}.`
      : `Llegaron ${num(f.count)} clientes nuevos ${p}. El más nuevo es ${first!.title}.${compared(f.count, f.before?.count, ask.period, "es", num)}`;
  },
  received(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `El último pago es de ${money(first.cents ?? 0)}, de ${first.title}, ${onDay(first.at!, "es", now, zone)}.` : "Todavía no hay pagos.";
    if (ask.name && f.count === 1) return `${ask.name} pagó ${money(f.cents!)} ${onDay(first!.at!, "es", now, zone)}.`;
    if (ask.name)
      return f.count
        ? `${ask.name} pagó ${money(f.cents!)}${p ? ` ${p}` : " en total"}, en ${num(f.count)} pagos. El último fue ${onDay(first!.at!, "es", now, zone)}.`
        : `No veo ningún pago de ${ask.name}${p ? ` ${p}` : ""}.`;
    if (!f.count) return `No entró dinero ${p || "todavía"}.${compared(0, f.before?.cents, ask.period, "es", money)}`;
    const from = f.count === 1 ? `de ${first!.title}` : `en ${num(f.count)} pagos`;
    return `Entraron ${money(f.cents!)} ${p}, ${from}.${compared(f.cents!, f.before?.cents, ask.period, "es", money)}`;
  },
  invoiced(f, ask, p, now, zone) {
    const [first] = f.rows;
    if (ask.last) return first ? `La última factura es ${first.detail}, de ${first.title}, por ${money(first.cents ?? 0)}, ${onDay(first.at!, "es", now, zone)}.` : "Todavía no hay facturas.";
    if (ask.name)
      return f.count
        ? `${ask.name} tiene ${num(f.count)} ${plural(f.count, "factura", "facturas")}${p ? ` ${p}` : ""}, por ${money(f.cents!)}.`
        : `No veo ninguna factura de ${ask.name}${p ? ` ${p}` : ""}.`;
    if (!p) return f.count ? `Tienes ${num(f.count)} ${plural(f.count, "factura", "facturas")} en total, por ${money(f.cents!)}.` : "Todavía no hay facturas.";
    if (!f.count) return `No se facturó nada ${p}.${compared(0, f.before?.cents, ask.period, "es", money)}`;
    return `Facturaste ${money(f.cents!)} ${p}, en ${num(f.count)} ${plural(f.count, "factura", "facturas")}.${compared(f.cents!, f.before?.cents, ask.period, "es", money)}`;
  },
  owed(f, ask) {
    const [first] = f.rows;
    if (ask.name)
      return f.count
        ? `${ask.name} te debe ${money(f.cents!)} en ${num(f.count)} ${plural(f.count, "factura", "facturas")}.${f.late ? (f.late === f.count ? " Todo está vencido." : ` De eso, ${money(f.late_cents!)} ya están vencidos.`) : ""}`
        : `${ask.name} no te debe nada ahora.`;
    if (!f.count) return "Nadie te debe dinero ahora.";
    const late = f.late
      ? ` ${f.late === f.count ? "Todas están vencidas" : f.late === 1 ? "Una está vencida" : `${num(f.late)} están vencidas`}${f.late === f.count ? "" : `, por ${money(f.late_cents!)}`}.`
      : " Ninguna está vencida.";
    return `Los clientes te deben ${money(f.cents!)} en ${num(f.count)} ${plural(f.count, "factura", "facturas")}.${late}${f.rows.length > 1 ? ` La mayor parte es de ${first!.title}, ${money(first!.cents ?? 0)}.` : ""}`;
  },
  overdue(f, ask) {
    const [first] = f.rows;
    if (!f.count) return ask.name ? `${ask.name} no tiene facturas vencidas.` : "No hay ninguna factura vencida. Muy bien.";
    if (ask.name) return `${ask.name} tiene ${num(f.count)} ${plural(f.count, "factura vencida", "facturas vencidas")}, por ${money(f.cents!)}.`;
    if (f.count === 1) return `Hay una factura vencida: ${first!.title}, ${money(first!.cents ?? 0)}.`;
    return `Hay ${num(f.count)} facturas vencidas, por ${money(f.cents!)} en total. La mayor es de ${first!.title}, ${money(first!.cents ?? 0)}.`;
  },
  spent(f, ask, p) {
    const [first] = f.rows;
    if (ask.name)
      return f.count
        ? `Gastaste ${money(f.cents!)} en ${ask.name}${p ? ` ${p}` : ""}, en ${num(f.count)} ${plural(f.count, "gasto", "gastos")}.${compared(f.cents!, f.before?.cents, ask.period, "es", money)}`
        : `No veo gastos de ${ask.name}${p ? ` ${p}` : ""}.`;
    if (!f.count) return `${p ? `No tuviste gastos ${p}` : "No hay gastos todavía"}.${compared(0, f.before?.cents, ask.period, "es", money)}`;
    return `Gastaste ${money(f.cents!)} ${p || "en total"}.${f.rows.length > 1 ? ` La mayor parte fue en ${first!.title.toLowerCase()}, ${money(first!.cents ?? 0)}.` : first ? ` Todo fue en ${first.title.toLowerCase()}.` : ""}${compared(f.cents!, f.before?.cents, ask.period, "es", money)}`;
  },
  profit(f, _ask, p) {
    if (!f.in_cents && !f.out_cents) return `No entró ni salió dinero ${p}.`;
    const end = f.cents! < 0 ? `Salieron ${money(-f.cents!)} más de los que entraron.` : `Quedan ${money(f.cents!)}.`;
    return `${capital(p)} entraron ${money(f.in_cents!)} y salieron ${money(f.out_cents!)}. ${end}`;
  },
  estimates(f, ask) {
    const kind = f.proposals === f.count ? plural(f.count, "propuesta", "propuestas") : f.proposals ? "presupuestos y propuestas" : plural(f.count, "presupuesto", "presupuestos");
    if (!f.count) return ask.name ? `No hay nada esperando respuesta de ${ask.name}.` : "No hay presupuestos ni propuestas esperando respuesta.";
    return `${num(f.count)} ${kind} ${plural(f.count, "espera", "esperan")} respuesta, por ${money(f.cents!)}. Lo más reciente es para ${f.rows[0]!.title}.`;
  },
  best(f, _ask, p) {
    const [first, ...more] = f.rows;
    if (!first) return `Ningún cliente ha pagado ${p} todavía.`;
    return `Tu mejor cliente ${p} es ${first.title}, con ${money(first.cents ?? 0)}.${
      more.length
        ? ` ${plural(Math.min(2, more.length), "Le sigue", "Le siguen")} ${and(
            more.slice(0, 2).map((r) => r.title),
            "es",
          )}.`
        : ""
    }`;
  },
  appointments(f, ask, p, now, zone) {
    const next = nextOf(f, now) ?? (ask.period && f.rows[0]);
    const one = next && `${next.title}${next.detail && !next.title.includes(next.detail) ? `, con ${next.detail},` : ""}`;
    const when = next && `${ask.period && /^(today|yesterday|tomorrow|weekday)/.test(ask.period) ? "" : `${onDay(next.at!, "es", now, zone)} `}${atTime(next.at!, "es", zone)}`;
    if (!f.count) return ask.name ? `No veo ninguna cita con ${ask.name}${p ? ` ${p}` : ""}.` : p ? `No hay nada programado ${p}.` : "No hay nada programado en las próximas semanas.";
    if (f.count === 1) return p ? `Una cita ${p}: ${one} ${when}.` : `Tu próxima cita es ${one} ${when}.`;
    return `Tienes ${num(f.count)} citas ${p || "próximas"}.${next ? ` La ${f.rows[0] === next && ask.period !== "today" ? "primera" : "próxima"} es ${one} ${when}.` : ""}`;
  },
  tasks(f, ask, p, now, zone) {
    const own = !ask.team;
    const n = ask.late ? f.late! : own ? f.count : f.team!;
    const [first] = f.rows;
    const team = own && !f.count && f.team ? ` El equipo tiene ${num(f.team)} abiertas.` : "";
    if (!n) return ask.late ? "Ninguna de tus tareas está atrasada." : p ? `No tienes tareas para ${p}.${team}` : own ? `No tienes tareas abiertas.${team}` : "No hay tareas abiertas.";
    if (ask.late) return `${num(n)} de tus tareas ${plural(n, "está atrasada", "están atrasadas")}. La más vieja es ${first!.title}.`;
    if (p) return `${own ? "Tienes" : "Hay"} ${num(n)} ${plural(n, "tarea", "tareas")} para ${p}.${own ? ` ${plural(n, "Es", "Primero")}: ${first!.title}.` : ""}`;
    const due = own
      ? [f.late ? `${num(f.late)} ${plural(f.late, "está atrasada", "están atrasadas")}` : "", f.today ? `${num(f.today)} ${plural(f.today, "es", "son")} para hoy` : ""].filter(Boolean)
      : [];
    return `${own ? "Tienes" : "El equipo tiene"} ${num(n)} ${plural(n, "tarea abierta", "tareas abiertas")}.${due.length ? ` ${capital(and(due, "es"))}.` : ""}${own && first ? ` Primero: ${first.title}${first.at ? `, para ${onDay(first.at, "es", now, zone)}` : ""}.` : ""}`;
  },
  projects(f, ask, p) {
    if (ask.late) return f.late ? `${num(f.late)} ${plural(f.late, "proyecto pasó", "proyectos pasaron")} su fecha límite.` : "Ningún proyecto pasó su fecha límite.";
    if (!f.count) return p ? `No hay proyectos nuevos ${p}.` : ask.name ? `No veo proyectos abiertos de ${ask.name}.` : "No hay proyectos en marcha ahora.";
    if (p) return `${num(f.count)} ${plural(f.count, "proyecto nuevo", "proyectos nuevos")} ${p}. El más reciente es ${f.rows[0]!.title}.`;
    return `${ask.name ? `${ask.name} tiene` : "Tienes"} ${num(f.count)} ${plural(f.count, "proyecto", "proyectos")} en marcha.${f.late ? ` ${num(f.late)} ${plural(f.late, "pasó su fecha límite", "pasaron su fecha límite")}.` : ""} El último en que se trabajó es ${f.rows[0]!.title}.`;
  },
  tickets(f, ask, p) {
    if (!f.count) return p ? `No hay tickets nuevos ${p}.` : "No hay ningún ticket de soporte abierto.";
    if (p) return `${num(f.count)} ${plural(f.count, "ticket nuevo", "tickets nuevos")} ${p}. El último: ${f.rows[0]!.title}.`;
    return `Hay ${num(f.count)} ${plural(f.count, "ticket de soporte abierto", "tickets de soporte abiertos")}. El último: ${f.rows[0]!.title}.`;
  },
};

function day(f: Figures, lang: Lang, now: Date, zone?: string): string {
  const es = lang === "es";
  const p = f.parts ?? {};
  const out = [hello(lang, now)];
  const visits = p.appointments;
  if (visits) {
    const next = nextOf(visits, now);
    const when = next && `${next.title} ${atTime(next.at!, lang, zone)}`;
    if (!visits.count) out.push(es ? "Hoy no tienes citas." : "You have no appointments today.");
    else if (!next)
      out.push(
        es
          ? `Ya ${plural(visits.count, "pasó tu cita", `pasaron tus ${visits.count} citas`)} de hoy.`
          : `Your ${plural(visits.count, "appointment", `${visits.count} appointments`)} for today ${plural(visits.count, "is", "are")} done.`,
      );
    else if (visits.count === 1) out.push(es ? `Hoy tienes una cita: ${when}.` : `You have one appointment today: ${when}.`);
    else out.push(es ? `Hoy tienes ${visits.count} citas. La próxima es ${when}.` : `You have ${visits.count} appointments today. The next is ${when}.`);
  }
  const tasks = p.tasks;
  if (tasks && (tasks.today || tasks.late)) {
    const all = es
      ? [
          tasks.today ? `${tasks.today} ${plural(tasks.today, "tarea es", "tareas son")} para hoy` : "",
          tasks.late ? `${tasks.late} ${tasks.today ? "" : plural(tasks.late, "tarea ", "tareas ")}${plural(tasks.late, "está atrasada", "están atrasadas")}` : "",
        ]
      : [
          tasks.today ? `${tasks.today} ${plural(tasks.today, "task is", "tasks are")} due today` : "",
          tasks.late ? `${tasks.late} ${tasks.today ? "" : plural(tasks.late, "task ", "tasks ")}${plural(tasks.late, "is", "are")} overdue` : "",
        ];
    out.push(`${capital(and(all.filter(Boolean), lang))}.`);
  } else if (tasks)
    out.push(
      tasks.count
        ? es
          ? plural(tasks.count, "Tienes una tarea abierta, y no es para hoy.", `Ninguna de tus ${tasks.count} tareas es para hoy.`)
          : plural(tasks.count, "You have one open task, not due today.", `None of your ${tasks.count} tasks is due today.`)
        : "",
    );
  if (p.leads?.count)
    out.push(
      es ? `${plural(p.leads.count, "Llegó un prospecto nuevo", `Llegaron ${p.leads.count} prospectos nuevos`)}.` : `${plural(p.leads.count, "One new lead", `${p.leads.count} new leads`)} came in.`,
    );
  if (p.overdue?.count)
    out.push(
      es
        ? `Y hay ${plural(p.overdue.count, "una factura vencida", `${p.overdue.count} facturas vencidas`)}, por ${money(p.overdue.cents!)}.`
        : `And ${plural(p.overdue.count, "one invoice is", `${p.overdue.count} invoices are`)} overdue, for ${money(p.overdue.cents!)}.`,
    );
  return out.filter(Boolean).join(" ");
}

function business(f: Figures, ask: Ask, lang: Lang, p: string): string {
  const es = lang === "es";
  const { received, invoiced, spent, leads, overdue } = f.parts ?? {};
  const out: string[] = [];
  if (received)
    out.push(
      (es
        ? `${capital(p)} ${received.cents ? `entraron ${money(received.cents)}` : "no ha entrado dinero"}${spent?.cents ? ` y salieron ${money(spent.cents)}` : ""}.`
        : `${capital(p)} ${received.cents ? `${money(received.cents)} came in` : "no money has come in"}${spent?.cents ? ` and ${money(spent.cents)} went out` : ""}.`) +
        compared(received.cents ?? 0, received.before?.cents, ask.period, lang, money),
    );
  if (invoiced?.cents) out.push(es ? `Facturaste ${money(invoiced.cents)}.` : `You invoiced ${money(invoiced.cents)}.`);
  if (leads)
    out.push(
      es
        ? `${leads.count ? plural(leads.count, "Llegó un prospecto nuevo", `Llegaron ${num(leads.count)} prospectos nuevos`) : "No llegaron prospectos nuevos"}.`
        : `${leads.count ? plural(leads.count, "One new lead", `${num(leads.count)} new leads`) : "No new leads"} came in.`,
    );
  if (overdue?.count)
    out.push(
      es
        ? `${plural(overdue.count, "Una factura está vencida", `${num(overdue.count)} facturas están vencidas`)}, por ${money(overdue.cents!)}.`
        : `${plural(overdue.count, "One invoice is", `${num(overdue.count)} invoices are`)} overdue, for ${money(overdue.cents!)}.`,
    );
  return out.join(" ");
}

const TITLES: Record<About, [en: string, es: string]> = {
  leads: ["Leads", "Prospectos"],
  customers: ["Customers", "Clientes"],
  received: ["Money in", "Dinero recibido"],
  invoiced: ["Invoiced", "Facturado"],
  owed: ["Who owes you", "Quién te debe"],
  overdue: ["Overdue invoices", "Facturas vencidas"],
  spent: ["Spent", "Gastos"],
  profit: ["In and out", "Entradas y salidas"],
  estimates: ["Waiting for an answer", "Esperando respuesta"],
  best: ["Best customers", "Mejores clientes"],
  appointments: ["Appointments", "Citas"],
  tasks: ["Your tasks", "Tus tareas"],
  projects: ["Projects", "Proyectos"],
  tickets: ["Support tickets", "Tickets de soporte"],
  contact: ["Contact", "Contacto"],
  day: ["Your day", "Tu día"],
  business: ["Business", "El negocio"],
};
const titleOf = (about: About, lang: Lang) => TITLES[about][lang === "es" ? 1 : 0];

/** The page behind these shows them another way, so a number on the link would puzzle people. */
const UNCOUNTED: About[] = ["owed", "best", "spent", "estimates"];

const KIND: Record<string, [en: string, es: string]> = { customer: ["customer", "cliente"], lead: ["lead", "prospecto"], vendor: ["vendor", "proveedor"], staff: ["staff", "personal"] };
/** The sentence, and the table behind it. */
export function answer(asked: Ask, f: Figures, lang: Lang, where: Where, now = new Date()): Told {
  const es = lang === "es";
  const [only, ...others] = f.who ?? [];
  const people = asked.about === "contact";
  if (f.who && !only)
    return {
      line: people
        ? es
          ? `No veo a nadie llamado «${asked.name}».`
          : `I don't see anybody called “${asked.name}”.`
        : es
          ? `No veo ningún cliente llamado «${asked.name}».`
          : `I don't see a customer called “${asked.name}”.`,
      nobody: true,
    };
  if (others.length) {
    const kinds = new Set(f.who!.map((one) => one.kind));
    // Two with the very same name: the CRM then says what tells them apart. Of a phone number the end is enough.
    const title = ({ name, detail, kind }: (typeof others)[number]) => {
      if (!detail) return kinds.size > 1 && KIND[kind!] ? `${name}, ${KIND[kind!]![es ? 1 : 0]}` : name;
      const end = /\d{4}$/.exec(detail.replace(/\D/g, ""))?.[0];
      return `${name}, ${end ? `${es ? "teléfono terminado en" : "phone ending in"} ${end}` : detail}`;
    };
    return {
      line: es ? "Hay varios con ese nombre. ¿Cuál?" : "There are several with that name. Which one?",
      which: f.who!.map((one) => ({ title: title(one), ask: { ...asked, name: one.name, id: one.id, ...(one.kind ? { kind: one.kind } : {}) } })),
    };
  }
  // The name as it is written in the CRM, also when it was heard a little differently.
  const ask = only ? { ...asked, name: only.name } : asked;
  if (ask.about === "contact") return reached(ask, f, lang, where);
  if (where.called && f.rows.some((r) => r.kind === "category")) f = { ...f, rows: f.rows.map((r) => (r.kind === "category" ? { ...r, title: where.called!(r.title, lang) } : r)) };
  const p = periodName(ask.period, lang);
  const list = (about: About, figures: Figures, period?: string) => where.list({ ...ask, about, period }, figures);
  const summed = (about: About, part: Figures | undefined, period?: string): Row[] =>
    part
      ? [
          {
            title: titleOf(about, lang),
            value: part.cents !== undefined ? usd.format(part.cents / 100) : num(part.count),
            href: list(about, part, period),
            ...(part.cents !== undefined && part.count ? { detail: num(part.count) } : {}),
          },
        ]
      : [];

  if (ask.about === "day" || ask.about === "business") {
    const parts = f.parts ?? {};
    const whole = ask.about === "day";
    const rows = whole
      ? [...summed("appointments", parts.appointments, "today"), ...summed("tasks", parts.tasks), ...summed("leads", parts.leads, "today"), ...summed("overdue", parts.overdue)]
      : (["received", "invoiced", "spent", "leads", "overdue"] as const).flatMap((about) => summed(about, parts[about], about === "overdue" ? undefined : ask.period));
    return {
      line: whole ? day(f, lang, now, where.zone) : business(f, ask, lang, p),
      card: { title: `${titleOf(ask.about, lang)}${whole ? "" : ` · ${p}`}`, rows: rows.map(({ title, value, href }) => ({ title, value, href })) },
    };
  }
  const line = (es ? ES : EN)[ask.about](f, ask, p, now, where.zone).replace(/\s+/g, " ").trim();
  if (ask.about === "profit")
    return {
      line,
      card: {
        title: `${titleOf("profit", lang)} · ${p}`,
        rows: [...summed("received", { count: 0, cents: f.in_cents, rows: [], days: f.days }, ask.period), ...summed("spent", { count: 0, cents: f.out_cents, rows: [], days: f.days }, ask.period)],
      },
    };
  const timed = ask.about === "appointments";
  const rows = f.rows.map((r): Row => {
    const count = r.count
      ? ask.about === "owed"
        ? `${num(r.count)} ${es ? plural(r.count, "factura", "facturas") : plural(r.count, "invoice", "invoices")}`
        : ask.about === "best"
          ? `${num(r.count)} ${es ? plural(r.count, "pago", "pagos") : plural(r.count, "payment", "payments")}`
          : ""
      : "";
    const at = r.at ? capital(`${onDay(r.at, lang, now, where.zone).replace(/^(on|el) /, "")}${timed && r.at.length > 10 ? `, ${clock(r.at, lang, where.zone)}` : ""}`) : "";
    const detail = [timed ? "" : r.detail, count, ask.about === "spent" ? "" : at, timed ? r.detail : ""].filter(Boolean).join(" · ");
    return { title: r.title || "—", ...(detail ? { detail } : {}), ...(r.cents != null ? { value: usd.format(r.cents / 100) } : {}), ...(r.id != null ? { href: where.record(r.kind, r.id) } : {}) };
  });
  if (!rows.length) return { line };
  const total = ask.about === "tasks" && ask.team ? (f.team ?? f.count) : f.count;
  const href = list(ask.about, f, ask.period);
  return {
    line,
    card: {
      title: `${titleOf(ask.about, lang)}${p ? ` · ${p}` : ""}`,
      rows,
      ...(href
        ? {
            all: {
              label: timed ? (es ? "Abrir el calendario" : "Open the calendar") : UNCOUNTED.includes(ask.about) ? (es ? "Ver todo" : "See all") : `${es ? "Ver todo" : "See all"} (${num(total)})`,
              href,
            },
          }
        : {}),
    },
  };
}
