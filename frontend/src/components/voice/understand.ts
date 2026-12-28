/**
 * Voice commands, part 5: from words to one command. Pure code: the same words always give the
 * same command, nothing on the screen is touched here. Both languages are always understood.
 */
import { readQuestion, sameFor, type Ask } from "./answers";
import { cutParts, kindOf, labelWords, LONG, type Part } from "./fields";
import { deal, everyday, from, hereOf, isPronoun, LINES, readOrder, sorting, type FileJob } from "./everyday";
import { isName } from "./names";
import { readScroll, scrollGoal, type Scroll } from "./scroll";
import { count, madeOn, menuOption, oneMore, pageAt, type Menu } from "./questions";
import { asksMissing, bareValue, isAt, itemsOf, notHere, readChoices, readDays, readForm, readGoTo, startsWithBox, type Form, type FormCommand } from "./form";
import { readExact, readRewrite } from "./exact";
import type { Reach } from "./reach";
import { readAlter, readSwitch, type AlterCommand, type Kinds as AlterKinds } from "./alter";
import { isLabel } from "./labels";
import { readAdd, readRecord, type Kinds, type RecordCommand } from "./records";
import { readChat, readTone, type Chat } from "./talk";
import { alike, endDate, isSmall, matchName, ordinal, plain, readNumber, say, strip, tidy, toWords, words, type Lang, type Word } from "./words";

export type FilterId =
  | "all"
  | "mine"
  | "unpaid"
  | "paid"
  | "partial"
  | "overdue"
  | "draft"
  | "sent"
  | "accepted"
  | "declined"
  | "expired"
  | "expiring"
  | "open"
  | "closed"
  | "cancelled"
  | "active"
  | "inactive"
  | "signed"
  | "unsigned"
  | "unassigned"
  | "today"
  | "week"
  | "progress"
  | "finished"
  | "not_started"
  | "hold"
  | "won"
  | "lost"
  | "junk"
  | "hot"
  | "recurring"
  | "billable"
  | "invoiced"
  | "not_invoiced"
  | "waiting"
  | "received"
  | "ordered"
  | "high"
  | "late"
  | "out";

export type Names = Record<Lang, string[]>;
export type Page = { id: string; href: string; /** What people call it */ names: Names };
export type ListPage = { page: string; search?: (q: string) => string; filters?: Partial<Record<FilterId, string>>; /** For GET /search and the like */ kind?: string };
export type Create = {
  id: string;
  href: string;
  names: Names;
  /** "an invoice for Smith": the customer. "An expense for gas": what it is. */
  forIs?: "customer" | "text";
  /** "…tomorrow at 3" belongs in the due or start date. */
  dated?: boolean;
  /** Its page takes one of these from the address (?customer=12): "for this customer". */
  from?: ReadonlyArray<"customer" | "lead" | "project">;
  /** Made with the button on that page: what stands on it after "New", in both languages. */
  press?: string[];
  /** The page or module it belongs to. */
  of?: Page;
  /** Added on the last line of a list with a form on every line: which list on the page. */
  row?: number;
};
export type Catalog = { pages: Page[]; lists: ListPage[]; creates: Create[] };

export type Command =
  | { do: "go"; page: Page }
  | { do: "list"; page: Page; list: ListPage; filter?: FilterId; q?: string; open?: boolean }
  | { do: "find"; q: string; kind?: string; page?: Page }
  /** `or`: other things of the same name. "A new status" is for leads, tickets or requests. */
  | { do: "create"; what: Create; lead: Word[]; parts: Part[]; or?: Create[] }
  | FormCommand
  | RecordCommand
  | AlterCommand
  /** "How many leads do I have?": open the list and say the number. `money`: "how much do they owe me". */
  | {
      do: "count";
      page: Page;
      list?: ListPage;
      filter?: FilterId;
      /** The filter as it was said. */ said?: string;
      q?: string;
      money?: boolean;
      /** They asked for only some of them, which the list cannot show. */ loose?: boolean;
      /** What is on the screen now, as it is filtered. */ here?: boolean;
    }
  /** One of the choices of the list that is open: the second one, or by its name. */
  | { do: "option"; n?: number; words: string[]; said: string }
  /** "Yes, delete it", to the CRM's own question. */
  | { do: "agree" }
  /** `file`: "print it", "download the PDF". That button can also be in the record's own menu. */
  | { do: "press"; words: string[]; said: string; verb: boolean; file?: FileJob }
  | { do: "pick"; n: number }
  /** Page 3 of the list. */
  | { do: "page"; n: number }
  /** The list, by one of its columns. */
  | {
      do: "sort";
      /** Empty: the column it is sorted by now. */ by: string[];
      said: string;
      way?: "up" | "down" | "flip";
      /** "Open the latest invoice": then the first one opens. */ open?: boolean;
    }
  | Scroll
  /** "Scroll down to Maria". */
  | { do: "scroll"; to: "name"; words: string[]; said: string }
  | { do: "back" | "forward" | "reload" | "close" | "next" | "previous" | "save" | "cancel" | "yes" | "no" | "stop" | "help" | "helper" | "dark" | "light" | "clear" | "undo"; /** "Close Maria": which one. */ words?: string[] }
  /** "What is missing?", in the form that is open. */
  | { do: "missing" }
  /** The voice's own settings: how fast, how loud, which voice. */
  | { do: "settings" }
  | { do: "language"; lang: Lang }
  /** Answer out loud, or only in writing. */
  | { do: "sound"; on: boolean }
  /** Say the last answer again. */
  | { do: "repeat" }
  /** Only stop what is going on: speaking, or a long piece of work. */
  | { do: "halt" }
  /** Speak faster (1), slower (-1), or as always (0). And louder or softer. */
  | { do: "speed"; by: -1 | 0 | 1 }
  | { do: "volume"; by: -1 | 1 }
  /** Turn the microphone off for a while. */
  | { do: "pause" }
  /** Out of the way, or large again. */
  | { do: "size"; small: boolean }
  /** "How much came in this month?": said here, with a small table; no page opens. `or`: when there are no numbers to be had. */
  | { do: "answer"; ask: Ask; or?: Command }
  /** Open the list behind the answer. */
  | { do: "all" }
  /** "How are you?" */
  | { do: "chat"; chat: Chat }
  /** "What is his phone number?", on a customer's page. */
  | { do: "tell"; what: Reach }
  /** "Hello", "thank you": a short word back. */
  | { do: "greet"; thanks: boolean }
  | { do: "ask"; question: string }
  | { do: "guarded"; verb: string; words: string[]; said: string };

export type Heard = {
  command: Command;
  lang: Lang;
  /** Harmless and easy to undo: may run before the sentence is final. */ quick: boolean;
  /** Has a name or other free text, which only the right language spells right. */ free: boolean;
  /** False when it may be a wrong guess: with an AI key, the AI is asked instead. */
  sure: boolean;
  /** Only a value ("John Smith"), put where it fits: any real command goes first. */
  weak?: boolean;
  /** Said in the same breath: "…and then find Martinez". */
  then?: Heard[];
  /** "No, I said customers": first put the last thing back. */
  undo?: boolean;
  /** "…never mind": also put back what already happened while it was being said. */
  drop?: boolean;
};

/** What is on the screen now. Read only when needed. */
export type Screen = {
  labels: () => string[][];
  buttons: () => string[][];
  /** Only those of the page or window, without the menus around it. */ own?: () => string[][];
  /** Tabs and views of this page, and whether one leads to another page. */ tabs?: () => Array<{ w: string[]; to: string }>;
  /** Buttons that send the form they are in. "New task" on the form for a new task is not its "Create task". */ submits?: () => string[][];
  /** The box filled in last, for "no, I said Tampa". */ last?: () => string[] | null;
  /** The open form, box by box. */ form?: () => Form;
  /** The list of choices that is open. */ menu?: () => Menu | null;
  /** The address: "create one" is about this page. */ here?: () => string;
  /** The answers that were just offered: "leave without saving". */ offered?: () => string[][];
  /** The last question about the business, for "and yesterday?". */ asked?: () => Ask | null;
  /** One record is open, not a list of them. */ record?: () => boolean;
  /** The answer has a list behind it: "show them all". */ behind?: () => boolean;
};

/* ------------------------------------------------------------------ whole sentences */

/** One command per line: how it is said in English, then in Spanish. */
const WHOLE: Array<[Command, string, string]> = [
  [
    { do: "stop" },
    "stop listening, turn off, turn off the mic, turn off the microphone, mic off, microphone off, goodbye, good bye, bye, bye bye, see you, see you later, good night, that is all, that's all, thats it for today, turn yourself off, close the voice",
    "deja de escuchar, deja de oir, apagate, apaga el microfono, apaga el micro, eso es todo, adios, hasta luego, nos vemos, chao, ya no escuches, cierra la voz",
  ],
  [
    { do: "halt" },
    "stop, stop it, stop that, stop please, ok stop, stop now, enough, thats enough, that is enough, quit it",
    "para, detente, alto, basta, ya basta, para ya, ya para, parale, ya estuvo, suficiente",
  ],
  [
    { do: "speed", by: 1 },
    "faster, talk faster, speak faster, go faster, speed up, a little faster, a bit faster, can you talk faster, can you speak faster, talk a little faster, speak a little faster, too slow, you are too slow, youre too slow, you talk too slow, you speak too slow, just say it faster",
    "mas rapido, habla mas rapido, un poco mas rapido, habla un poco mas rapido, acelera, puedes hablar mas rapido, muy lento, hablas muy lento, vas muy lento, mas aprisa",
  ],
  [
    { do: "speed", by: -1 },
    "slower, talk slower, speak slower, slow down, a little slower, a bit slower, can you talk slower, can you speak slower, talk a little slower, speak a little slower, too fast, you are too fast, youre too fast, you talk too fast, you speak too fast, speak more slowly, talk more slowly, more slowly",
    "mas lento, mas despacio, habla mas despacio, habla mas lento, un poco mas despacio, un poco mas lento, despacio, muy rapido, hablas muy rapido, vas muy rapido, puedes hablar mas despacio, puedes hablar mas lento",
  ],
  [
    { do: "speed", by: 0 },
    "normal speed, talk normally, speak normally, regular speed, talk normal, speak normal, back to normal speed",
    "velocidad normal, habla normal, a velocidad normal, habla como antes",
  ],
  [
    { do: "volume", by: 1 },
    "louder, talk louder, speak louder, speak up, turn it up, turn up the volume, volume up, a little louder, a bit louder, i cant hear you, i can not hear you, i cannot hear you, i can barely hear you, too quiet, you are too quiet, youre too quiet",
    "mas alto, habla mas alto, habla mas fuerte, mas fuerte, sube el volumen, subele, subele al volumen, no te oigo, no te escucho, un poco mas alto, un poco mas fuerte, muy bajo, hablas muy bajo",
  ],
  [
    { do: "volume", by: -1 },
    "quieter, softer, talk softer, speak softer, talk quieter, speak quieter, lower your voice, turn it down, turn down the volume, volume down, too loud, you are too loud, youre too loud, you talk too loud, a little quieter, a little softer, a bit quieter, not so loud",
    "mas bajo, habla mas bajo, baja la voz, baja el volumen, bajale, bajale al volumen, un poco mas bajo, muy alto, hablas muy alto, no tan alto, mas bajito, habla mas bajito",
  ],
  [
    { do: "pause" },
    "pause, take a break, go to sleep, sleep, pause the microphone, pause the voice, pause listening",
    "pausa, descansa, duermete, haz una pausa, pausa el microfono, tomate un descanso",
  ],
  [
    { do: "size", small: true },
    "minimize, make it small, make it smaller, make yourself small, get out of the way, move out of the way, step aside, get smaller, hide yourself",
    "minimiza, minimizar, hazte chico, hazte chica, hazte pequeno, hazte pequena, hazlo pequeno, hazlo mas pequeno, hazte a un lado, quitate de en medio, escondete",
  ],
  [{ do: "size", small: false }, "maximize, make it big, make it bigger, make it large, make yourself big, get bigger", "maximiza, maximizar, hazte grande, hazlo grande, hazlo mas grande"],
  [
    { do: "sound", on: false },
    "be quiet, quiet, mute, mute it, mute yourself, mute the voice, stop talking, stop speaking, silence, dont talk, dont speak, do not talk, do not speak, no talking, no voice, turn off the sound, turn off the voice, turn the sound off, turn the voice off, sound off, voice off, shut up, hush",
    "callate, silencio, guarda silencio, no hables, no me hables, deja de hablar, sin voz, sin sonido, quita la voz, quita el sonido, apaga la voz, apaga el sonido",
  ],
  [
    { do: "sound", on: true },
    "unmute, unmute yourself, talk to me, speak to me, talk again, speak again, turn on the sound, turn on the voice, turn the sound on, turn the voice on, sound on, voice on, answer out loud, say it out loud, read it out loud, answer me out loud",
    "hablame, habla, habla otra vez, vuelve a hablar, con voz, con sonido, activa la voz, activa el sonido, enciende la voz, pon la voz, pon el sonido, responde en voz alta, contesta en voz alta, dilo en voz alta, contestame en voz alta",
  ],
  [
    { do: "repeat" },
    "repeat, repeat that, repeat it, repeat that please, say that again, say it again, can you repeat that, can you say that again, what did you say, what was that, come again, pardon",
    "repite, repitelo, repite eso, repitelo por favor, puedes repetir, puedes repetirlo, dilo otra vez, que dijiste, como dijiste, que fue eso, me lo repites",
  ],
  [
    { do: "greet", thanks: true },
    "thank you, thanks, thank you very much, thank you so much, thanks a lot, many thanks, ok thank you, okay thank you, ok thanks, great thanks, great thank you, perfect thank you, good job, well done",
    "gracias, muchas gracias, mil gracias, ok gracias, perfecto gracias, gracias por todo, muy amable, buen trabajo, bien hecho",
  ],
  [
    { do: "greet", thanks: false },
    "hello, hi, hey, hello there, hi there, hey there, good morning, good afternoon, good evening, are you there, can you hear me, do you hear me",
    "hola, buenos dias, buenas tardes, buenas noches, buenas, estas ahi, me oyes, me escuchas, puedes oirme",
  ],
  [
    { do: "help" },
    "help, what can i say, what can you do, what do i say, show commands, commands, voice commands, voice help, what can i do here, what can i do, what can i say here, what else can you do, what do you do",
    "ayuda, que puedo decir, que puedes hacer, que digo, comandos, comandos de voz, muestra los comandos, que puedo hacer aqui, que puedo hacer, que mas puedes hacer, que sabes hacer",
  ],
  [{ do: "yes" }, "yes, yeah, yep, yup, sure, correct, do it, go ahead, confirm", "si, claro, correcto, dale, hazlo, adelante, confirmar, confirma, confirmo, esta bien, de acuerdo, si por favor"],
  [
    { do: "agree" },
    "yes delete it, yes delete, yes delete this, yes delete that, yes delete them, yes delete everything, yes delete it all, yes please delete it, yes remove it, yes remove, yes erase it, yeah delete it, yep delete it, sure delete it, confirm delete, confirm the delete, yes im sure delete it, yes i am sure delete it, yes i want to delete it, delete it yes",
    "si eliminalo, si eliminala, si eliminar, si elimina, si borralo, si borrala, si borrar, si borra, si eliminalo por favor, si borralo por favor, si eliminalos, si borralos, si eliminar todo, si elimina todo, si borra todo, si quitalo, claro eliminalo, confirma eliminar, confirmar eliminar, confirmo eliminar, si quiero eliminarlo, si quiero borrarlo, si estoy seguro eliminalo, si estoy segura eliminalo, eliminalo si, borralo si",
  ],
  [{ do: "no" }, "no, nope, no thanks, no cancel that", "no gracias, no cancela eso, mejor no"],
  [
    { do: "save" },
    "save, save it, safe, safe it, saved, save the task, save the lead, save the customer, save the expense, save the form, save this, save that, save this one, save everything, save changes, save the changes, submit, submit it, press save, click save, hit save, tap save, and save, and save it",
    "guardar, guarda, guardalo, guardala, guarda esto, guarda la tarea, guarda el cliente, guarda el prospecto, guarda el gasto, guarda el formulario, guarda los cambios, guardar cambios, guardar los cambios, presiona guardar, dale guardar, dale a guardar, haz clic en guardar, y guarda, y guardalo",
  ],
  [{ do: "cancel" }, "cancel, cancel it, cancel that, cancel this, never mind, nevermind, forget it", "cancelar, cancela, cancelalo, cancela eso, cancela esto, olvidalo, dejalo"],
  [
    { do: "close" },
    "close, close it, close this, close that, close the window, close window, close this window, close the dialog, close the menu, close the page, close this page, close the card, close the answer, close the form, close this form, close the chat, close chat, close the help chat, close help chat, close the help, exit, clothes it, clothes this, clothes that, clothe it, close eat, close is, closet",
    "cierra, sierra, cerrar, cierralo, cierrala, cierralos, cierralas, cierra esto, cierra eso, cierra la ventana, cerrar ventana, cierra esta ventana, cierra el menu, cierra la pagina, cierra esta pagina, cierra la tarjeta, cierra la respuesta, cierra el formulario, cierra el chat, cierra el chat de ayuda, cierra la ayuda, sal, salir de aqui",
  ],
  [
    { do: "helper" },
    "open the help chat, open help chat, help chat, show the help chat, show me the help chat, open the helper, open the help, open the chat bot, open the chatbot, open the assistant, ask the helper",
    "abre el chat de ayuda, chat de ayuda, muestra el chat de ayuda, muestrame el chat de ayuda, abre la ayuda, abre el asistente, abre el chatbot",
  ],
  [
    { do: "back" },
    "back, go back, previous screen, last page, go back a page, take me back, return, go back one page, go back one step, go back one, one page back, one step back, go back to the previous page, go back to the last page, go back to the page before, go to the last page, take me back to the previous page, go to the previous screen, go back to the previous screen, back up, go back again, back again, back please, go bag, go bak, go pack, go beck, back to the list, go back to the list, take me back to the list, return to the list, back to list",
    "regresa, regresar, atras, ve atras, ir atras, vuelve, volver, vuelve atras, vuelve a atras, pagina de antes, regresame, para atras, hacia atras, regresa a la pagina anterior, vuelve a la pagina anterior, ve a la pagina de antes, regresa una pagina, una pagina atras, regresa a la anterior, vete para atras, ve para atras, echa para atras, vete atras, regresate, devuelvete, regresa otra vez, vuelve otra vez, vuelve a la lista, regresa a la lista, a la lista, volver a la lista, regresar a la lista",
  ],
  [
    { do: "undo" },
    "undo, undo that, undo it, undo this, no undo that, no undo it, take it back, take that back, put it back, put that back, wrong, no wrong, wrong one, wrong page, that is wrong, thats wrong, no thats wrong, that is not right, thats not right, that is not what i wanted, thats not what i wanted, that is not what i said, thats not what i said, not that, not that one, no not that, no not that one, i didnt want that, my mistake, oops, scratch that, strike that, no scratch that",
    "deshaz, deshacer, deshazlo, deshaz eso, deshaz esto, no deshazlo, eso no, no eso no, eso no es, no era eso, no es eso, no eso no es, eso no era, esta mal, eso esta mal, esto esta mal, me equivoque, equivocado, pagina equivocada, no queria eso, eso no es lo que queria, eso no es lo que dije, dejalo como estaba, ups",
  ],
  [{ do: "forward" }, "forward, go forward", "adelante una pagina, ve adelante, ir adelante, hacia adelante"],
  [
    { do: "reload" },
    "refresh, reload, refresh the page, reload the page, refresh page, update the page",
    "actualiza la pagina, actualizar, actualizar la pagina, recarga, recargar, recarga la pagina, refresca, refresca la pagina",
  ],
  [
    { do: "next" },
    "next, next page, go to the next page, go to next page, show more, more",
    "siguiente, pagina siguiente, siguiente pagina, la siguiente, proxima pagina, ve a la siguiente pagina, ver mas, muestra mas, mas",
  ],
  [{ do: "previous" }, "previous, previous page, go to the previous page, go to previous page", "anterior, pagina anterior, la anterior, ve a la pagina anterior"],
  [
    { do: "scroll", to: "down" },
    "scroll down, down, dumb, go dumb, scroll dumb, go down, move down, page down, scroll",
    "baja, abajo, bajar, mas abajo, ve abajo, baja mas, desplaza hacia abajo, desliza hacia abajo, hacia abajo",
  ],
  [
    { do: "scroll", to: "up" },
    "scroll up, up, go up, move up, page up",
    "sube, arriba, subir, mas arriba, ve arriba, sube mas, desplaza hacia arriba, desliza hacia arriba, hacia arriba",
  ],
  [
    { do: "scroll", to: "top" },
    "top, scroll to top, scroll to the top, go to the top, go to top, top of the page, back to top, go to the top of the page",
    "hasta arriba, ve al principio, al principio, al inicio de la pagina, sube hasta arriba, ve hasta arriba, sube al principio",
  ],
  [
    { do: "scroll", to: "bottom" },
    "bottom, scroll to bottom, scroll to the bottom, go to the bottom, go to bottom, bottom of the page, end of the page",
    "hasta abajo, ve al final, al final, baja hasta abajo, ve hasta abajo, baja al final, al final de la pagina",
  ],
  [
    { do: "dark" },
    "dark mode, dark theme, turn on dark mode, switch to dark mode, go dark, make it dark, use dark mode",
    "modo oscuro, tema oscuro, activa el modo oscuro, pon el modo oscuro, pon modo oscuro, cambia a modo oscuro",
  ],
  [
    { do: "light" },
    "light mode, light theme, turn on light mode, turn off dark mode, switch to light mode, make it light, use light mode",
    "modo claro, tema claro, activa el modo claro, pon el modo claro, pon modo claro, quita el modo oscuro, cambia a modo claro",
  ],
  [
    { do: "clear" },
    "clear filters, clear the filters, remove filters, reset filters, clear search, clear the search, show all, show everything, show all of them, show them all, show me all of them, show me everything, reset the filters, reset filter, clear filter, clear the filter, remove the filters, remove the filter, clear all filters, remove all filters, reset the list, show the whole list, show the full list, clear all",
    "quita los filtros, quitar filtros, borra los filtros, limpia los filtros, limpiar filtros, borra la busqueda, limpia la busqueda, muestra todo, muestra todos, ver todo, ver todos, muestrame todo, muestrame todos, muestrame todas, muestra todas, ver todas, quita el filtro, quitar los filtros, borra el filtro, limpia el filtro, quita todos los filtros, muestra la lista completa, ver la lista completa",
  ],
  [
    { do: "settings" },
    "voice settings, open voice settings, open the voice settings, show the voice settings, show me the voice settings, go to the voice settings, sound settings, open the sound settings, change the voice, change your voice, change voice, i want another voice, another voice, use another voice, use a different voice, a different voice, different voice, male voice, female voice, use a male voice, use a female voice, change to a male voice, change to a female voice",
    "ajustes de voz, abre los ajustes de voz, los ajustes de voz, muestra los ajustes de voz, muestrame los ajustes de voz, ajustes de la voz, abre los ajustes de la voz, configuracion de voz, abre la configuracion de voz, configuracion de la voz, abre la configuracion de la voz, cambia la voz, cambiar la voz, cambia tu voz, cambia de voz, quiero otra voz, otra voz, usa otra voz, pon otra voz, voz de hombre, voz de mujer, usa una voz de hombre, usa una voz de mujer, pon una voz de hombre, pon una voz de mujer",
  ],
  [
    { do: "language", lang: "es" },
    "spanish, speak spanish, in spanish, switch to spanish, change to spanish, change the language to spanish, switch the language to spanish, change language to spanish, set the language to spanish, speak in spanish, talk in spanish, talk to me in spanish, answer in spanish, use spanish",
    "espanol, en espanol, habla espanol, cambia a espanol, cambiar a espanol, cambia el idioma a espanol, pon el idioma en espanol, habla en espanol, hablame en espanol, responde en espanol, contesta en espanol, usa espanol, ponlo en espanol",
  ],
  [
    { do: "language", lang: "en" },
    "english, speak english, in english, switch to english, change to english, change the language to english, switch the language to english, change language to english, set the language to english, speak in english, talk in english, talk to me in english, answer in english, use english",
    "ingles, en ingles, habla ingles, cambia a ingles, cambiar a ingles, cambia el idioma a ingles, pon el idioma en ingles, habla en ingles, hablame en ingles, responde en ingles, contesta en ingles, usa ingles, ponlo en ingles",
  ],
];
const LEAVE = new Set(
  "leave,leave it,leave anyway,leave this,leave the page,leave without saving,yes leave,yes leave it,dont save,dont save it,do not save,do not save it,discard,discard it,discard changes,discard the changes,without saving,close without saving,salir,sal,salir sin guardar,sal sin guardar,si salir,sin guardar,no guardar,no guardes,no lo guardes,descartar,descartalo,descarta,cerrar sin guardar,cierra sin guardar".split(
    ",",
  ),
);
/** A whole sentence that is one fixed command. */
export const fixedCommand = (list: string[]): { command: Command; lang: Lang; loose?: boolean } | undefined => SENTENCES.get(list.join(" ")) ?? readScroll(list) ?? undefined;
const SENTENCES = new Map(
  WHOLE.flatMap(([command, en, es]) =>
    [
      [en, "en"],
      [es, "es"],
    ].flatMap(([list, lang]) => list!.split(", ").map((s) => [plain(s), { command, lang: lang as Lang }] as const)),
  ),
);
SENTENCES.set("no", { command: { do: "no" }, lang: "en" });
// Not in the list above: its words count as commands, and "a new leave" is a misheard lead.
for (const p of LEAVE) if (/sav|discard|guard|descart/.test(p)) SENTENCES.set(p, { command: { do: "cancel" }, lang: /guard|descart/.test(p) ? "es" : "en" });
/** How those begin: "abre el chat" may go on with "de ayuda", so it waits for the end of the sentence. */
const BEGUN = new Set([...SENTENCES.keys()].flatMap((s) => s.split(" ").map((_, i, all) => all.slice(0, i).join(" "))));
/** With the table of an answer on the screen: the page it is from. */
const ALL = new Set(
  "see all,see them all,see all of them,show all,show them all,show me all of them,show me them all,show me all,open all,open them,open them all,open the list,open the full list,show me the list,show the list,show me the full list,show the full list,see the list,see the full list,open the table,show me the table,show the table,see the table,see the full table,show me the full table,show everything,show me everything,open it,open that,open this,the full list,the list,ver todo,ver todos,ver todas,muestrame todo,muestrame todos,muestrame todas,muestra todo,muestra todos,muestra todas,abre la lista,abre la lista completa,ver la lista,ver la lista completa,muestrame la lista,muestrame la lista completa,abre la tabla,ver la tabla,muestrame la tabla,abrelo,abrela,abrelos,abrelas,abre todo,abre todos,la lista completa,open the record,open their record,open the customer,open the lead,open the vendor,open their page,open their profile,open the profile,show me the record,go to the record,go to their page,go there,take me there,abre la ficha,abre su ficha,abre el registro,abre el cliente,abre el prospecto,abre el proveedor,abre su pagina,muestrame la ficha,ver la ficha,ve a la ficha,ve a su ficha,ve alla,llevame alla".split(
    ",",
  ),
);
/** Not a ticket or a task: those are finished by it (see records.ts). */
const SHUTS = new Set(["close", "shut", "collapse", "fold", "contrae", "colapsa", "pliega", "cierra", "cerrar", "cierre"]);
const SHUT =
  /^(?:close|shut|collapse|fold(?: up)?|contrae|colapsa|pliega|cierra|cerrar|cierre) (?!.*\b(?:date|time|fecha|hora|out|sesion|first|second|third|last|primer[oa]?|segund[oa]|tercer[oa]?|ultim[oa]|tickets?|tasks?|projects?|jobs?|deals?|opportunit\w+|claims?|leads?|permits?|tareas?|proyectos?|trabajos?|negocios?|oportunidad\w*|reclamos?|prospectos?|permisos?|casos?)\b)\S+(?: \S+){0,3}$/;
/** To a page, and not to what was just talked about. */
const GO = /^(open|go|take|bring|abre|abrir|abreme|ve|vamos|ir|llevame)$/;
const QUICK = new Set(["back", "forward", "close", "next", "previous", "scroll", "dark", "light", "help"]);

/* ------------------------------------------------------------------ verbs */

const phrases = (text: string) =>
  text
    .split(",")
    .map((p) => plain(p).split(" "))
    .sort((a, b) => b.length - a.length);
const V = {
  open: {
    en: phrases(
      "open,open up,goto,go too,go two,go to the,go to,go down to the,go down to,go up to the,go up to,go over to the,go over to,go into,go,show me,show us,show,see,view,go back to,back to,return to,get back to,take me back to,take me to,bring me to,bring me,bring up,pull up,display,list,navigate to,get me,switch to,load,check,look at,jump to,give me,where are,where is,pull,view the,have a look at,take a look at,take a look,have a look,looking for,im looking for,i am looking for,im looking at,get to,find me",
    ),
    es: phrases(
      "me ensenar,ensenarme,ensenar,ensenanos,me mostrar,me abrir,busco,estoy buscando,echale un vistazo a,dale un vistazo a,me abres,me abras,abres,abras,me muestras,me muestres,muestras,muestres,me ensenas,me ensenes,abrirnos,abrenos,mostrarnos,muestranos,vete al,ve,vayamos a,regresa a,regresa al,regresame a,regresame al,regresar a,vuelve a,vuelve al,volver a,volver al,de vuelta a,abre,abrir,abra,abreme,abrirme,ve a,ve al,vete a,ir a,ir al,vaya a,vamos a,vamos al,voy a,muestra,muestrame,mostrar,muestre,muestreme,mostrarme,ensename,ver,quiero ver,llevame a,llevame al,llevame,dame,lista,listar,entra a,entra en,entrar a,pasa a,pasame a,revisa,revisar,donde esta,donde estan",
    ),
  },
  create: {
    en: phrases(
      "create me,make me,write me,draft me,set me up,sign up,onboard,add me,get me started on,start me,create,add,make,start,register,record,log,book,schedule,set up,write,write up,put in,enter,draft,new",
    ),
    es: phrases(
      "me creas,me crees,crees,creas,me agregas,agregues,agregas,me haces,hagas,crearme,agregarme,crea,crear,cree,creame,agrega,agregar,agregue,agregame,anade,anadir,registra,registrar,registre,anota,anotar,anotame,programa,programar,agenda,agendar,agendame,reserva,reservar,haz,hacer,hazme,mete,escribe,da de alta,nuevo,nueva,apunta,apuntar",
    ),
  },
  find: {
    en: phrases("find,find me,search for,search,look for,look up,lookup,where is,locate,searching for,looking for,im looking for,i am looking for,im searching for,im trying to find"),
    es: phrases("me buscas,busques,buscas,buscarme,estoy buscando,busco,busca,buscar,buscame,busque,encuentra,encontrar,encuentrame,localiza,donde esta"),
  },
  press: {
    en: phrases(
      "press,press on,click,click on,click onto,click in,click into,click at,click upon,clicking on,clicking,clicked on,clicked,clicks on,clicks,quick on,flick on,kick on,lick on,klick on,klick,clique on,clique,double click,double click on,left click on,tap,tap on,hit,hit on,push,push on,select,choose,pick,expand,unfold,fold out",
    ),
    es: phrases(
      "presiona,presionar,presione,haz clic en,haz click en,hacer clic en,hacer click en,haz clic sobre,haz clic a,haz click a,has clic en,has click en,haz clip en,has clip en,haz clic,haz click,has clic,has click,clic en,click en,clip en,clic a,click a,dale a,dale clic a,dale clic en,dale click a,dale click en,pulsa,pulsar,toca,tocar,aprieta,oprime,selecciona,seleccionar,elige,elegir,escoge,escoger,da clic en,da click en,dar clic en,doble clic en,expande,expandir,despliega,desplegar",
    ),
  },
  set: {
    en: phrases("set,set the,change,put,put in,fill in,fill,type,type in,enter,write,make,update,said,said the"),
    es: phrases("pon,ponle,poner,cambia,cambiar,cambiale,escribe,escribir,llena,rellena,llenar,coloca,colocar,actualiza,agrega,agregale,anade,ingresa,ingresar"),
  },
  on: { en: phrases("turn on,switch on,check,tick,enable,activate"), es: phrases("activa,activar,enciende,marca,marcar,habilita,prende") },
  off: { en: phrases("turn off,switch off,uncheck,untick,disable,deactivate"), es: phrases("desactiva,desactivar,apaga,desmarca,desmarcar,deshabilita,quita") },
  guard: {
    en: phrases("delete,remove,erase,send,pay,refund,void,approve,publish,sign out,log out,log me out,sign me out,logout,signout,sign,archive,convert"),
    es: phrases(
      "elimina,eliminar,borra,borrar,envia,enviar,envialo,manda,mandar,mandalo,paga,pagar,reembolsa,reembolsar,anula,anular,aprueba,aprobar,publica,publicar,cierra sesion,cierra la sesion,cierra mi sesion,cerrar la sesion,cerrar mi sesion,cerrar sesion,sacame,firma,firmar,archiva,archivar,convierte,convertir",
    ),
  },
} as const;
export type VerbId = keyof typeof V;

export function verb(id: VerbId, list: string[]): { used: number; lang: Lang } | null {
  for (const lang of ["en", "es"] as const) for (const p of V[id][lang]) if (p.length <= list.length && p.every((w, i) => list[i] === w)) return { used: p.length, lang };
  return null;
}

/* ------------------------------------------------------------------ list words: "unpaid", "vencidas" */

const FILTERS: Array<[FilterId, string]> = [
  ["overdue", "overdue,past due,late,behind,passed due,vencidas,vencida,vencidos,vencido,atrasadas,atrasados,atrasada,atrasado"],
  [
    "unpaid",
    "unpaid,not paid,outstanding,still owed,owed,due,sin pagar,no pagadas,no pagada,no estan pagadas,no esta pagada,no han pagado,no se han pagado,are not paid,arent paid,not been paid,havent been paid,havent paid,impagas,impaga,por pagar,por cobrar,que me deben",
  ],
  ["partial", "partially paid,partly paid,partial,parcialmente pagadas,pagadas en parte,parciales"],
  ["paid", "paid,pagadas,pagada,pagados,pagado"],
  ["draft", "draft,drafts,in draft,borrador,borradores,en borrador"],
  ["sent", "sent,enviadas,enviados,enviada,enviado"],
  ["accepted", "accepted,approved,aceptadas,aceptados,aprobadas,aprobados"],
  ["declined", "declined,rejected,rechazadas,rechazados"],
  ["expiring", "about to expire,expiring,expiring soon,por vencer,a punto de vencer"],
  ["expired", "expired,expiradas,expirados,caducadas,caducados,caducos"],
  ["not_started", "not started,sin empezar,sin iniciar,no iniciadas,no iniciados,no empezadas"],
  ["progress", "in progress,ongoing,started,en progreso,en curso,en proceso"],
  ["finished", "finished,completed,complete,done,terminadas,terminados,completadas,completados,finalizados,finalizadas"],
  ["hold", "on hold,paused,en espera,en pausa,pausados"],
  ["cancelled", "cancelled,canceled,void,canceladas,cancelados,anuladas,anulados"],
  ["unsigned", "unsigned,not signed,waiting for signature,awaiting signature,sin firmar,no firmados,por firmar"],
  ["signed", "signed,firmados,firmadas"],
  ["unassigned", "unassigned,not assigned,sin asignar,no asignados,no asignadas"],
  ["mine", "my,mine,assigned to me,mis,mios,mias,asignadas a mi,asignados a mi"],
  ["today", "due today,for today,today,today's,todays,de hoy,para hoy,hoy"],
  ["week", "this week,for this week,due this week,de esta semana,esta semana,para esta semana"],
  ["closed", "closed,cerradas,cerrados,cerrada,cerrado"],
  ["open", "open,abiertas,abiertos,abierta,abierto,pending,pendientes,pendiente"],
  ["inactive", "inactive,inactivos,inactivas"],
  ["active", "active,current,activos,activas,actuales"],
  ["won", "won,ganados,ganadas"],
  ["lost", "lost,perdidos,perdidas"],
  ["junk", "junk,spam,basura"],
  ["hot", "hot,calientes"],
  ["recurring", "recurring,repeating,recurrentes,repetidas,repetidos"],
  ["not_invoiced", "not invoiced,unbilled,not billed,sin facturar,no facturados"],
  ["invoiced", "invoiced,billed,facturados,facturadas"],
  ["billable", "billable,facturables"],
  ["waiting", "waiting,waiting for review,awaiting reply,awaiting,esperando,en revision,por revisar"],
  ["received", "received,recibidas,recibidos"],
  ["ordered", "ordered,pedidas,ordenadas"],
  ["high", "urgent,high priority,important,urgentes,prioridad alta,importantes"],
  ["out", "handed out,entregados,entregadas"],
  ["all", "all,every,todas,todos,todas las,todos los"],
];
const FILTER_WORDS = FILTERS.flatMap(([id, text]) => text.split(",").map((p) => ({ id, w: p.split(" ") }))).sort((a, b) => b.w.length - a.w.length);

/* ------------------------------------------------------------------ names of pages and records */

export type Named = { names: Names };
const cache = new WeakMap<Named, Array<{ lang: Lang; w: string[] }>>();
const namesOf = (x: Named) => {
  let list = cache.get(x);
  if (!list) {
    list = (["en", "es"] as const).flatMap((lang) => x.names[lang].map((n) => ({ lang, w: tidy(toWords(n)).map((w) => w.n) }))).filter((n) => n.w.length);
    cache.set(x, list);
  }
  return list;
};

/** The longest name said anywhere in the words. */
export function findName<T extends Named>(list: string[], items: T[], from = 0, until = list.length): { item: T; lang: Lang; at: number; used: number; score: number } | null {
  let best: { item: T; lang: Lang; at: number; used: number; score: number; rank: number } | null = null;
  for (const item of items)
    for (const { lang, w: name } of namesOf(item)) {
      for (let at = from; at + name.length <= list.length && at < until; at++) {
        let score = 1;
        for (let k = 0; k < name.length && score; k++) {
          const s = alike(list[at + k]!, name[k]!);
          score = s ? Math.min(score, s) : 0;
        }
        if (!score) continue;
        const rank = name.length * 10 + name.join("").length / 10 + score * 5 - at * 0.5;
        if (!best || rank > best.rank) best = { item, lang, at, used: name.length, score, rank };
      }
    }
  return best;
}

/** What is in a list, and not how it is: "invoices" is no "invoiced" said badly, "clientes" no "calientes", "pedidos" no "perdidos". */
const NOUN = /^(?:invoices?|orders?|import|clientes?|facturas?|pedidos?|orden|ordenes)$/;
export function takeFilters(list: Word[]): { rest: Word[]; found: FilterId[]; said: string[] } {
  const rest = [...list];
  const found: FilterId[] = [];
  const said: string[] = [];
  for (let i = 0; i < rest.length;) {
    const near = (said: string, w: string) => w.length > 5 && !NOUN.test(said) && alike(said, w) >= 0.85;
    const hit = FILTER_WORDS.find((f) => f.w.every((w, k) => rest[i + k]?.n === w || (rest[i + k] && near(rest[i + k]!.n, w))));
    if (hit) {
      found.push(hit.id);
      said.push(say(rest.splice(i, hit.w.length)));
    } else i++;
  }
  return { rest, found, said };
}

export const trimSmall = (list: Word[]) => {
  let out = list;
  while (
    out.length &&
    (isSmall(out[0]!.n) ||
      [
        "called",
        "named",
        "llamado",
        "llamada",
        "number",
        "numero",
        "from",
        "about",
        "screen",
        "page",
        "section",
        "pagina",
        "pantalla",
        "seccion",
        "that",
        "are",
        "is",
        "que",
        "estan",
        "esta",
        "his",
        "her",
        "their",
        "its",
        "any",
        "me",
        "invoice",
      ].includes(out[0]!.n)) &&
    !(out.length === 1 && /^\d/.test(out[0]!.n))
  )
    out = out.slice(1);
  while (
    out.length &&
    (isSmall(out.at(-1)!.n) ||
      [
        "page",
        "screen",
        "section",
        "list",
        "tab",
        "pagina",
        "pantalla",
        "seccion",
        "lista",
        "that",
        "are",
        "is",
        "es",
        "que",
        "estan",
        "esta",
        "me",
        "tengo",
        "tenemos",
        "hay",
        "have",
        "there",
        "ones",
        "one",
        "again",
        "otra",
        "vez",
        "here",
        "aqui",
      ].includes(out.at(-1)!.n))
  )
    out = out.slice(0, -1);
  return out;
};

/* ------------------------------------------------------------------ language of the words */

/** Words of commands, not of names. */
export const common = (w: string) => EN_ONLY.has(w) || ES_ONLY.has(w) || isSmall(w) || COMMAND_WORDS.has(w);
const COMMAND_WORDS = new Set(
  Object.values(V)
    .flatMap((v) => [...v.en, ...v.es].flat())
    .filter((w) => w.length > 2)
    .concat(WHOLE.flatMap(([, en, es]) => plain(`${en} ${es}`).split(" "))),
);
const EN_ONLY = new Set(
  "the my show me open go to find create add new please what how is with for customer customers invoice invoices lead leads task tasks set change press click save and unpaid overdue called named phone first second third next".split(
    " ",
  ),
);
const ES_ONLY = new Set(
  "el la los las mis muestra muestrame abre ve al busca crea agrega nuevo nueva por favor que como es con para cliente clientes factura facturas prospecto prospectos tarea tareas pon cambia presiona guarda y sin pagar vencidas llamado llamada telefono de del un una primero segundo".split(
    " ",
  ),
);
export function languageOf(list: string[], fallback: Lang): Lang {
  let en = 0;
  let es = 0;
  for (const w of list) {
    if (EN_ONLY.has(w)) en++;
    if (ES_ONLY.has(w)) es++;
  }
  return en === es ? fallback : en > es ? "en" : "es";
}

/* ------------------------------------------------------------------ the whole sentence */

export const NONE: Screen = { labels: () => [], buttons: () => [] };

const formOf = (screen: Screen): Form =>
  screen.form?.() ?? { fields: screen.labels().map((l) => ({ label: labelWords(l.join(" ")), kind: kindOf(l.join(" ")), type: "text", empty: true })), last: null, chosen: null, busy: false };

/** One command, said cleanly. Slips of the tongue and doubles are handled around it, in mend.ts. */
export function once(raw: Word[], catalog: Catalog, lang: Lang, screen: Screen = NONE): Heard | null {
  const h = command(raw, catalog, lang, screen);
  const form = raw.length ? screen.form?.() : undefined;
  const box = form?.chosen && form.fields.find((f) => f.label.join(" ") === form.chosen!.label.join(" "));
  if (!form || !box) return h;
  // In a note, "send the crew at eight" is part of the note. Moving around and naming a box still work.
  const c = h?.sure ? h.command : null;
  const order = fixedCommand(raw.map((w) => w.n));
  const text =
    box.type === "long" &&
    !form.chosen!.soft &&
    raw.length > 3 &&
    (!order || order.loose) &&
    !(
      c &&
      (["go", "fill", "focus", "step", "empty", "ask", "speed", "volume", "missing", "settings", "choices", "rewrite", "wipe"].includes(c.do) ||
        (c.do === "list" && !c.q) ||
        (c.do === "check" && form.fields.some((f) => f.type === "check" && f.label.join(" ") === c.words.join(" "))))
    );
  const parts = text || !h || (!h.sure && !h.weak) || (box.type === "long" && h.command.do === "greet") ? bareValue(clean(raw), form, common) : null;
  return parts ? { command: { do: "fill", parts }, lang, quick: false, free: true, sure: true, weak: true } : h;
}
/** Without "please" and the like, but word for word. */
const clean = (raw: Word[]) => strip(raw);

function command(raw: Word[], catalog: Catalog, lang: Lang, screen: Screen): Heard | null {
  if (!raw.length || raw.length > 60) return null;
  const writing = screen.form?.();
  const page = writing?.fields.length ? writing : null;
  const chosen = page?.chosen && page.fields.find((f) => isAt(page.chosen, f));
  // "Go down to the site again" is a command, but not in the middle of a note.
  const noted = chosen?.type === "long";
  const whole = (list: Word[]) => {
    const hit = fixedCommand(list.map((w) => w.n));
    return hit?.loose && noted ? undefined : hit;
  };
  const list = tidy(raw);
  const n = list.map((w) => w.n);
  const said = languageOf(n, lang);
  // "Close" may go on with "the task", "help" with "chat".
  const half = (n.length === 1 || SHUTS.has(n[0]!)) && BEGUN.has(n.join(" "));
  const done = (command: Command, l: Lang = said, free = false): Heard => ({ command, lang: l, quick: QUICK.has(command.do) && !half, free, sure: certain(command) });

  const fixed = whole(raw) ?? whole(list) ?? whole(strip(raw));
  // "Delete the last word", "start over". On a list "clear all" is about its filters.
  const menu = screen.menu?.() ?? null;
  // Some lists cannot be shown open: their choices count all the same.
  const native = chosen?.options?.some((o) => o.join(" ") === n.join(" ") || o.join(" ") === raw.map((w) => w.n).join(" ")) ?? false;
  const isOption =
    native ||
    (menu?.options.some((o) => [n, raw.map((w) => w.n)].some((x) => x.length > 0 && `${o.join(" ")} `.startsWith(`${x.join(" ")} `) && (x.length > 2 || x.length === o.length))) ??
      false);
  const text = page && !isOption && (readRewrite(raw, page) ?? readRewrite(list, page));
  if (text) return done(text);
  // The calendar is open, or a report asks for its days: "10 12 2001", "from October 1 to October 31".
  const days = writing && !menu ? readDays(raw, writing) : null;
  if (days) return done({ do: "fill", parts: days }, said, true);
  // A list of choices is open: "the second one", "Northstar".
  if (page && !fixed && !isOption) {
    // "What is it about roof leak", "clear the permit number", "uncheck hide from customer": the names on the screen first.
    const exact = readExact(raw, page) ?? readExact(list, page);
    const label = exact?.command.do === "fill" ? exact.command.parts[0]!.label : exact && "label" in exact.command ? exact.command.label : null;
    const button = exact?.command.do === "focus" && screen.buttons().some((b) => b.join(" ") === n.join(" "));
    if (exact && !button && !(menu && (label?.length ?? 2) < 2)) return done(exact.command, verb("set", n)?.lang ?? said, exact.command.do === "fill");
    // "Open the project dropdown", while another list is open.
    const other = menu ? readChoices(list, page) : null;
    if (other?.do === "choices" && page.fields.some((f) => f.label.join(" ") === other.label?.join(" "))) return done(other);
  }
  const choice = menu && (!fixed || isOption) ? menuOption(list, menu, screen.buttons) : null;
  if (choice) return done(choice, said, true);
  const offered = screen.offered?.() ?? [];
  if (offered.length && (LEAVE.has(n.join(" ")) || !(fixed && ["yes", "no", "save", "cancel", "close", "stop", "undo", "agree"].includes(fixed.command.do)))) {
    const name = trimSmall(list.slice(verb("press", n)?.used ?? verb("open", n)?.used ?? 0)).map((w) => w.n);
    const near = offered.map((o, i) => ({ i, s: LEAVE.has(n.join(" ")) && LEAVE.has(o.join(" ")) ? 1 : matchName(name, o) })).sort((a, b) => b.s - a.s);
    // "3 invoices are overdue." "Show me the invoices" are those three, but "open the invoices" is the page with that name.
    const page = near[0]!.s < 0.95 && GO.test(n[0]!) && catalog.pages.some((p) => namesOf(p).some(({ w }) => w.join(" ") === name.join(" ")));
    if (!page && near[0]!.s >= 0.75 && near[0]!.s > (near[1]?.s ?? 0) + 0.02) return done({ do: "pick", n: near[0]!.i + 1 });
  }
  if (screen.behind?.() && [raw, list, strip(raw)].some((x) => ALL.has(x.map((w) => w.n).join(" ")))) return done({ do: "all" });
  // "Show approved", "go to settings": a tab of this very page goes before a page that sounds like it.
  const tabs = writing?.busy ? [] : (screen.tabs?.() ?? []);
  if (tabs.length) {
    const go = verb("open", n) ?? verb("press", n);
    const said = raw
      .map((w) => w.n)
      .slice(
        verb(
          "open",
          raw.map((w) => w.n),
        )?.used ?? 0,
      )
      .join(" ");
    const name = trimSmall(list.slice(go?.used ?? 0)).map((w) => w.n);
    // "List" and "all" are names here.
    const hit = tabs.find((t) => t.w.join(" ") === said) ?? (big(name).length ? tabs.find((t) => big(t.w).join(" ") === big(name).join(" ")) : undefined);
    const same = hit && catalog.pages.find((p) => namesOf(p).some((x) => x.w.join(" ") === name.join(" ")));
    // "All invoices", "the invoices page": not those of this customer alone.
    const wide = same && raw.some((w) => /^(all|every|page|list|todos|todas|pagina|lista)$/.test(w.n));
    const part = hit && !wide && (!same || hit.to.startsWith(`/${(screen.here?.() ?? "").split("/")[1]}`));
    if (hit && !wide && (go ? part || /^(show|see|muestra|ver)$/.test(n[0]!) : part && !fixed))
      return done({ do: "press", words: hit.w, said: say(list.slice(go?.used ?? 0)), verb: true }, go?.lang ?? languageOf(n, lang));
  }
  if (fixed) return done(fixed.command, raw.length === 1 && raw[0]!.n === "no" ? lang : fixed.lang);
  // "Scroll down to Maria Lopez": the name may go on.
  const goal = noted ? null : scrollGoal(raw.map((w) => w.n));
  const reached = goal ? trimSmall(raw.slice(goal.from)) : [];
  if (goal && reached.length && reached.length < 9)
    return { ...done({ do: "scroll", to: "name", words: reached.map((w) => w.n), said: say(reached) }, goal.lang, true), quick: false };
  // "Change Alex's phone number to…": any box of any record, and any setting.
  const kindAt: AlterKinds = (w) => {
    const hit = findName(w, [...catalog.creates, ...catalog.pages.filter((p) => p.id === "staff" || p.id === "contacts" || catalog.lists.some((l) => l.page === p.id))], 0, 1);
    if (!hit || hit.at !== 0 || hit.score < 0.9) return null;
    const made = catalog.creates.find((c) => c === hit.item);
    const page = made ? (made.of ?? catalog.pages.find((p) => madeOn(p, catalog) === made || (made.id === "contact" && p.id === "contacts"))) : (hit.item as Page);
    return page ? { id: page.id, href: made?.of ? made.href : page.href, used: hit.used } : null;
  };
  const kinds: Kinds = (w) => {
    const hit = findName(w, [...catalog.creates, ...catalog.lists.map((l) => catalog.pages.find((p) => p.id === l.page)!).filter(Boolean)], 0, 1);
    const of = hit && (hit.item as Create).of;
    return hit && hit.at === 0 ? { page: (of ?? hit.item).names.en[0] ?? hit.item.id, used: hit.used } : null;
  };
  const writes = writing?.chosen && !writing.chosen.soft && writing.fields.find((f) => isAt(writing.chosen, f))?.type === "long";
  // "Haz clic en María" changes nothing.
  const clicks = verb("press", n) !== null && /^(?:cli|kli|double|haz|has|hacer|tap|press|presion|puls|toca)/.test(n[0]!);
  const alter = writes || clicks ? null : readAlter(list, kindAt, said);
  const about = alter?.clear ? alter.command.tries[0]! : null;
  // On an open form "the company name" is a box there, "our company name" never is.
  if (
    alter &&
    about &&
    (about.who ||
      about.n ||
      (about.place && !(writing?.busy && about.place === "company" && !/^(our|nuestr[ao]s?)$/.test(list.find((w) => !isSmall(w.n) || /^(our|nuestr[ao]s?)$/.test(w.n))?.n ?? ""))))
  ) {
    const state = readRecord(list, kinds);
    // Some have their status on the page, and not on the form.
    const or: Command | undefined = state?.command.do === "mark" && about.who ? { ...state.command, target: { q: about.who } } : undefined;
    return { ...done({ ...alter.command, ...(or ? { or } : {}) }, alter.lang, true), sure: true };
  }
  const chat = readChat(raw) ?? readChat(strip(raw));
  if (chat) return done({ do: "chat", chat: chat.chat }, chat.lang);
  const tone = readTone(raw);
  if (tone) return done({ do: tone.do, by: tone.by }, tone.lang);

  // "Save the lead"
  if (/^(save|guarda|guardar|guardame)$/.test(n[0]!) && n.length < 6) {
    const kind = findName(n, catalog.creates, 1, 3);
    if (kind && kind.at + kind.used === n.length && n.slice(1, kind.at).every((w) => isSmall(w) || NEW.has(w))) return done({ do: "save" });
  }

  const labels = screen.labels();
  const form = labels.length ? formOf(screen) : null;
  // "Close the calendar" shuts what is open, and never opens it. "Close date Friday" is a box.
  if (SHUT.test(n.join(" ")) && !(form && startsWithBox(list, form))) return { ...done({ do: "close", words: trimSmall(list.slice(1)).map((w) => w.n) }), quick: false };
  if ((form?.busy || form?.chosen) && asksMissing(n)) return done({ do: "missing" });
  // "How many leads do I have?" And "how many are there?", about the list on the screen.
  const at0 = form?.busy ? null : hereOf(screen, catalog);
  const many = form && startsWithBox(list, form) ? null : count(list, catalog, at0?.list && !at0.record ? at0.page : null);
  const usual = many || readChoices(list, form) ? null : everyday(list, catalog, screen, form?.busy ?? false);
  // "How much came in this month?", "and last month?": about the business, answered on the spot. In a form it has to be clear.
  const before = screen.asked?.() ?? null;
  const question = readQuestion(list, said, before);
  // "Their phone number" is about the record that is open, "and their phone number" about whoever was asked about.
  const here = usual?.command.do === "tell" && screen.record?.() && !(question && /^(?:and|y|also|(?:and )?(?:what|how) about|que hay de) /.test(raw.map((w) => w.n).join(" ")));
  if (question && !here && usual?.command.do !== "create" && !(form?.busy && (!question.clear || startsWithBox(list, form)))) {
    const or = many ?? (usual?.command.do === "list" || usual?.command.do === "go" ? usual.command : undefined);
    return done({ do: "answer", ask: question.ask, ...(or ? { or } : {}) }, question.lang);
  }
  if (many) return done(many);
  // "Open the customer dropdown"
  const drop = readChoices(list, form);
  if (drop) return done(drop);
  if (usual) return { ...done(usual.command, usual.lang, usual.free), ...(usual.then ? { then: usual.then.map((c) => done(c, usual.lang, true)) } : {}) };

  // A question about the CRM goes to the help guide.
  if (
    /^(how many|how much|cuantos|cuantas|cuanto) .*\b(can|could|should|may|cost|costs|puedo|podemos|cuesta)\b/.test(raw.map((w) => w.n).join(" ")) ||
    /^(how (do|can|to|does|should)|where (do|can) i|what is|what are|what does|why|como (?!estas|esta usted|te va|andas|te llamas)|donde (puedo|se)|que es|que son|por que)\b/.test(
      raw.map((w) => w.n).join(" "),
    )
  )
    return done({ do: "ask", question: say(raw) }, said, true);

  // "The second one", "abre el tercero", "open number 3".
  const pick =
    /^(?:(?:open|show|show me|select|choose|pick|press|click|click on|abre|muestra|selecciona|elige|escoge|ver) )?(?:the |el |la |los |las )?(?:(\w+)(?: (?:one|result|row|record|resultado|registro|fila|card|person|people|name|item|entry|staff|staff member|team member|member|employee|worker|user|contact|subcontractor|ticket|persona|tarjeta|nombre|empleado|empleada|miembro|usuario|usuaria|contacto|invoice|customer|client|lead|task|project|job|estimate|proposal|contract|expense|vendor|factura|cliente|prospecto|tarea|proyecto|presupuesto|propuesta|contrato|gasto|proveedor))?|(?:number|numero|row|fila|opcion|option) (\w+))$/.exec(
      n.join(" "),
    );
  if (pick) {
    const nth = pick[1] ? ordinal(pick[1]) : (readNumber([pick[2]!])?.value ?? ordinal(pick[2]!));
    if (nth && nth <= 50) return done({ do: "pick", n: nth });
  }

  // Filling in: "set the city to Miami", "pon el teléfono 305…", or just "phone 305…" in a form.
  const tap = verb("press", n);
  const presses = tap ? trimSmall(list.slice(tap.used)) : [];
  // "Draft estimates" are the ones not sent yet, "draft an estimate" is a new one.
  const drafts = n[0] === "draft" && findName(n, catalog.pages, 1, 2)?.score === 1;
  const make = drafts ? null : (verb("create", n) ?? newAfter(n));
  const guard = n[0] === "sign" && n[1] === "up" ? null : verb("guard", n);
  const deletes = guard && /^(delete|remove|erase|elimina|eliminar|borra|borrar)$/.test(n[0]!);
  // "A new invoice" is a new record, also while a form is open. "Add the email john@…" is not.
  let newAt = make?.used ?? 0;
  while (make && newAt < n.length && (isSmall(n[newAt]!) || NEW.has(n[newAt]!))) newAt++;
  // "Log a call" is one that was made, "schedule a call" one to come.
  const call =
    make && newAt < n.length && /^(call|llamada)$/.test(n[newAt]!) && (newAt > make.used || newAt === n.length - 1 || /^(log|schedule|programa|agenda|registra)$/.test(n[0]!))
      ? catalog.creates.find((c) => c.id === (/^(log|record|registra|registrar|anota|anotar)$/.test(n[0]!) ? "Log a call" : "Schedule activity"))
      : undefined;
  const newHit = call ? { item: call, lang: make!.lang, at: newAt, used: 1, score: 1 } : make ? findName(n, catalog.creates, newAt, newAt + 1) : null;
  const anew =
    newHit &&
    (NEW.has(n[0]!) ||
      /^(create|make|start|crea|crear|cree|creame|haz|hacer|hazme)$/.test(n[0]!) ||
      n.slice(make!.used, newAt).some((w) => /^(a|an|un|una|new|nuevo|nueva|another|otro|otra)$/.test(w)));

  // "Create one", "add another": what the page is about.
  const one = make && !newHit ? oneMore(n, make.used) : 0;
  // On an invoice "add another one" is a line more.
  const line = one && form?.busy ? screen.buttons().findLast((b) => /^(add|agregar|anadir) (line|item|another|row|linea|articulo|otra|otro|fila)\b/.test(b.join(" "))) : undefined;
  if (line && make && n.length === make.used + one) return done({ do: "press", words: line, said: line.join(" "), verb: true }, make.lang);
  if (one && make) {
    const page = pageAt(screen.here?.() ?? "", catalog);
    const what = page && madeOn(page, catalog);
    if (what) return done(newRecord(what, list.slice(make.used + one), []), make.lang, list.length > make.used + one);
    const add = screen.buttons().find((b) => b.length > 1 && /^(new|add|nuevo|nueva|agregar|anadir)$/.test(b[0]!));
    if (add && list.length === make.used + one) return done({ do: "press", words: add, said: add.join(" "), verb: true }, make.lang);
  }
  // "New customer" while writing a proposal is the button there: the proposal stays open.
  if (form?.busy && anew && newHit) {
    const called = list
      .slice(newHit.at, newHit.at + newHit.used)
      .map((w) => w.n)
      .join(" ");
    const submits = screen.submits?.().map((b) => b.join(" ")) ?? [];
    const beside = screen
      .buttons()
      .find(
        (b) =>
          !submits.includes(b.join(" ")) &&
          /^(new|add|create|nuevo|nueva|agregar|crear|anadir)$/.test(b[0]!) &&
          [called, newHit.item.names.en[0]!.toLowerCase(), newHit.item.names.es[0]!.toLowerCase()].includes(b.slice(1).join(" ")),
      );
    const rest = list.slice(newHit.at + newHit.used);
    if (beside) {
      const made = rest.length ? newRecord(newHit.item, rest, []) : null;
      const parts = made?.do === "create" ? [...(made.lead.length ? [{ label: ["name"], kind: "name" as const, value: made.lead }] : []), ...made.parts] : [];
      return {
        ...done({ do: "press", words: beside, said: beside.join(" "), verb: true }, make!.lang, rest.length > 0),
        ...(parts.length ? { then: [done({ do: "fill", parts }, make!.lang, true)] } : {}),
      };
    }
  }

  // "Send an email to…" opens a new one; the sending itself stays with the person.
  if (guard && /^(send|envia|enviar|manda|mandar)$/.test(n[0]!)) {
    const to = findName(
      n,
      catalog.creates.filter((c) => c.id === "Email"),
      1,
      4,
    );
    if (to && n.slice(1, to.at).every((w) => isSmall(w) || NEW.has(w) || /^(me|him|her|them|le|les)$/.test(w))) {
      // Who it goes to stands on the page: "send him an email".
      const him = n.slice(1, to.at).filter((w) => /^(him|her|them|le|les)$/.test(w));
      const made = newRecord(to.item, list.slice(to.at + to.used), []);
      return done(him.length && made.do === "create" && !made.lead.length ? { ...made, parts: [{ label: ["to"], value: [{ o: "him", n: "him" }] }, ...made.parts] } : made, guard.lang, true);
    }
  }

  // "Add another item" on an invoice is its button; "add the phone…" fills in.
  const button = form?.fields.length && make ? readAdd(list, n, screen.own ?? screen.buttons) : null;
  const bareAdd = button?.command.do === "add" && ((!button.command.lead.length && !button.command.parts.length) || button.command.words.includes("line"));
  if (button && bareAdd && (!newHit || newHit.score < 1)) return done(button.command, button.lang);

  // "Click on new customer": a button's full name. "Click…" never fills anything in.
  if (
    tap &&
    presses.length &&
    screen.buttons().some(
      (b) =>
        matchName(
          presses.map((w) => w.n),
          b,
        ) >= 0.95 && b.length <= presses.length + 1,
    ) &&
    !(form && readGoTo(list, form))
  )
    return done({ do: "press", words: presses.map((w) => w.n), said: say(presses), verb: true }, tap.lang);
  const touch = tap && !/^(select|choose|pick|push|selecciona|seleccionar|elige|elegir|escoge|escoger)$/.test(n[0]!);

  if (form?.fields.length && !anew) {
    const named = startsWithBox(list, form);
    const open = named ? null : verb("open", n);
    const page = open && findName(n, catalog.pages, open.used, open.used + 2);
    const goTo = readGoTo(list, form);
    if (goTo && !(page && page.score === 1 && page.at + page.used === n.length)) return done(goTo);
    if (named || (!open && !touch && !verb("find", n) && (!guard || deletes))) {
      // "Notes" is also a tab here: that one first.
      const r = readForm(list, form, !screen.buttons().some((b) => b.filter((w) => !/^\d+$/.test(w)).join(" ") === n.join(" ")));
      if (r && !(r.lead && newHit)) {
        const c = r.command.do === "fill" ? { ...r.command, parts: latest(r.command.parts) } : r.command;
        const h = done(c, verb("set", n)?.lang ?? said, c.do === "fill");
        return { ...h, sure: h.sure && r.sure };
      }
    }
    // "Set Roof type to metal", said a little differently from the label.
    const set = verb("set", n);
    if (set) {
      const body = trimSmall(list.slice(set.used));
      const to = body.findIndex((w, i) => i > 0 && ["to", "as", "a", "como", "en"].includes(w.n));
      const name = to > 0 ? body.slice(0, to).map((w) => w.n) : [];
      // "Change the status to lost" is about the record, when that has one.
      const kind = form.busy && !readRecord(list, kinds)?.sure ? kindOf(name.join(" ")) : undefined;
      if (name.length && (kind || labels.some((l) => matchName(name, l) >= 0.6)) && body.length > to + 1)
        return done({ do: "fill", parts: [{ label: name, ...(kind ? { kind } : {}), value: body.slice(to + 1) }] }, set.lang, true);
    }
    // "Mark this lead as won", right after a note was written: an order, and not more of the note.
    const order = form.chosen?.soft && ORDERS.test(n[0]!) && readRecord(list, kinds)?.sure;
    if (form.chosen && !order && !open && !make && !verb("find", n) && !guard && !verb("press", n)) {
      const parts = bareValue(clean(raw), form, common);
      if (parts) return { ...done({ do: "fill", parts }, lang, true), sure: true, weak: true };
    }
  }

  if (guard && !deletes) {
    const rest = trimSmall(list.slice(guard.used));
    // "Archive" and "email" can also be the name of something here.
    return done({ do: "guarded", verb: n.slice(0, guard.used).join(" "), words: rest.map((w) => w.n), said: say(list) }, guard.lang);
  }

  const record = readRecord(list, kinds);
  // "Change the invoice prefix to PS", "change the phone to…".
  const change = record?.command.do === "edit" ? record.command : null;
  if (alter && (change || !record) && !(!alter.clear && /^(make|move)$/.test(n[0]!)))
    return { ...done({ ...alter.command, ...(change ? { or: change } : {}) }, alter.lang, true), sure: alter.command.tries.some((t) => isLabel(t.field)) };
  if (record) {
    const h = done(record.command, record.lang, true);
    return { ...h, sure: h.sure && record.sure };
  }

  // Making something new.
  if (make) {
    const at = newAt;
    const there = form?.busy ? null : findName(n, catalog.pages, at, at + 1);
    // "Contact" also sounds like "contract", and "vehicle" is one of the "vehicles".
    const named = there && (there.score >= 0.9 || namesOf(there.item).some((x) => x.w.length === 1 && [`${n[there.at]}s`, `${n[there.at]}es`].includes(x.w[0]!))) ? there : null;
    const hit = named && newHit && newHit.score < 0.9 && named.score > newHit.score ? null : newHit;
    // "New contact" is a button here, and no "contract".
    // More things are called that: the button on this page, or they say which.
    const called = hit ? n.slice(hit.at, hit.at + hit.used).join(" ") : "";
    const twins = hit?.score === 1 ? catalog.creates.filter((c) => c !== hit.item && namesOf(c).some((x) => x.w.join(" ") === called)) : [];
    const added = !hit || hit.score < 1 || hit.item.press || twins.length ? readAdd(list, n, screen.own ?? screen.buttons) : null;
    if (added) return done(added.command, added.lang, true);
    if (hit) {
      let rest = list.slice(hit.at + hit.used);
      while (rest.length && ["new", "nuevo", "nueva"].includes(rest[0]!.n)) rest = rest.slice(1);
      const made = newRecord(hit.item, rest, list.slice(hit.at, hit.at + hit.used));
      return done(twins.length && made.do === "create" ? { ...made, or: twins } : made, make.lang, rest.length > 0);
    }
    // "Add John Smith as a customer", "agrega a Juan Pérez como cliente"
    const as = n.findIndex((w, i) => i > at && ["as", "como"].includes(w));
    const kind = as > 0 ? findName(n, catalog.creates, as + 1, as + 4) : null;
    if (kind && kind.at + kind.used === n.length) return done({ do: "create", what: kind.item, lead: trimSmall(list.slice(at, as)), parts: [] }, make.lang, true);
    // "Add the big ladder to our tools", "agrega a Lopez a los proveedores"
    const to = form?.busy ? -1 : n.findLastIndex((w, i) => i > at && i < n.length - 1 && /^(to|a)$/.test(w));
    const group = to > 0 ? catalog.pages.find((p) => namesOf(p).some((x) => x.w.join(" ") === big(n.slice(to + 1)).join(" "))) : undefined;
    const kindOfIt = group && madeOn(group, catalog);
    if (kindOfIt) return done({ do: "create", what: kindOfIt, lead: trimSmall(list.slice(at, to)), parts: [] }, make.lang, true);
    // "Add a vehicle": made with the button on that page.
    if (named) {
      const cut = cutParts(list.slice(named.at + named.used), [], true, true);
      const names = [...named.item.names.en, ...named.item.names.es]
        .map((x) => plain(x))
        .flatMap((x) => [x, x.replace(/ies$/, "y"), x.replace(/s$/, ""), x.replace(/es$/, "")])
        // What the button on some pages says: "Add an item".
        .concat("item", "articulo");
      return {
        ...done({ do: "go", page: named.item }, make.lang),
        quick: false,
        then: [done({ do: "add", words: names, said: say(list.slice(named.at, named.at + named.used)), lead: trimSmall(cut.lead), parts: cut.parts, there: true }, make.lang, true)],
      };
    }
  }

  const on = verb("on", n);
  const off = verb("off", n);
  if (on || off) {
    const v = (off ?? on)!;
    const name = trimSmall(list.slice(v.used)).map((w) => w.n);
    if (name.length && [...labels, ...screen.buttons()].some((l) => matchName(name, l) >= 0.75))
      return done({ do: "check", words: name, said: say(list.slice(v.used)), on: !off }, v.lang);
    // A switch somewhere else: in the settings, or on the form of a record.
    if (
      name.length &&
      name.length <= 9 &&
      /^(turn|switch|enable|disable|activate|deactivate|activa|activar|desactiva|desactivar|prende|apaga|enciende|habilita|habilitar|deshabilita|deshabilitar)$/.test(n[0]!)
    )
      return { ...done(readSwitch(list.slice(v.used), !off, kindAt, v.lang), v.lang, true), sure: true };
  }

  const press = tap;
  // "Pick Helios" while no list is open: for the box with choices they were at, else the customer.
  if (
    press &&
    !touch &&
    presses.length &&
    presses.length <= 5 &&
    form?.busy &&
    !screen.buttons().some(
      (b) =>
        matchName(
          presses.map((w) => w.n),
          b,
        ) >= 0.9,
    )
  ) {
    const at =
      [form.chosen, form.last]
        .map((s) => s && form.fields.find((f) => f.label.join(" ") === s.label.join(" ") && (f.section ?? []).join(" ") === (s.in ?? []).join(" ")))
        .find((f) => f?.type === "choice") ?? form.fields.find((f) => f.type === "choice" && f.kind === "customer");
    if (at) return done({ do: "fill", parts: [{ label: at.label, kind: at.kind, value: presses, ...(at.section?.length ? { in: at.section } : {}) }] }, press.lang, true);
  }
  if (press && presses.length) return done({ do: "press", words: presses.map((w) => w.n), said: say(presses), verb: true }, press.lang);

  // Searching: "find Martinez", "busca facturas de Pérez".
  const find = verb("find", n);
  const lists = catalog.lists.map((l) => ({ l, page: catalog.pages.find((p) => p.id === l.page)! })).filter((x) => x.page);
  const listOf = (page: Page) => lists.find((x) => x.page === page)?.l;
  if (find && list.length > find.used) {
    const rest = trimSmall(list.slice(find.used));
    const hit = findName(
      rest.map((w) => w.n),
      lists.map((x) => x.page),
      0,
      1,
    );
    if (hit && hit.at === 0) {
      const q = trimSmall(rest.slice(hit.used));
      const list0 = listOf(hit.item)!;
      if (q.length && list0.search) return done({ do: "list", page: hit.item, list: list0, q: say(q), open: true }, find.lang, true);
    } else if (rest.length) {
      // "Find Parker's invoices"
      const of = findName(
        rest.map((w) => w.n),
        lists.filter((x) => x.l.search).map((x) => x.page),
      );
      const front = of && of.score >= 0.95 ? takeFilters(rest.slice(0, of.at)) : null;
      const q = front ? own(front.rest) : [];
      if (of && front && whose(front.rest, rest.slice(of.at + of.used), q)) {
        const l = listOf(of.item)!;
        return done({ do: "list", page: of.item, list: l, q: say(q), filter: front.found.find((id) => l.filters?.[id]), open: true }, find.lang, true);
      }
      return done({ do: "find", q: say(own(rest)) }, find.lang, true);
    }
  }

  // Opening pages and lists, with a filter or a name.
  const open = verb("open", n);
  const body = open ? list.slice(open.used) : list;
  if (body.length) {
    const hit = findName(
      body.map((w) => w.n),
      catalog.pages,
    );
    if (hit) {
      const page = hit.item;
      const l = listOf(page);
      // "Open the contacts" is a part of this page, "contracts" only sounds like it.
      const bare0 = trimSmall(body)
        .map((w) => w.n)
        .join(" ");
      const tab = open && (hit.score < 1 || page.id === "contacts") ? screen.buttons().find((b) => b.filter((w) => !/^\d+$/.test(w)).join(" ") === bare0) : undefined;
      if (tab) return done({ do: "press", words: tab, said: say(body), verb: true }, open!.lang);
      // "Open delivery and support": a row here with exactly that name, and not the page Support.
      const full = big(body.map((w) => w.n));
      const row = open && full.length > hit.used ? (screen.own ?? screen.buttons)().find((b) => big(b).join(" ") === full.join(" ")) : undefined;
      if (row) return done({ do: "press", words: row, said: say(body), verb: true }, open!.lang);
      // "Parker's unpaid invoices": the name is his, also with "unpaid" in between.
      // "Only his unpaid ones": the first word says nothing more.
      const front = takeFilters(body.slice(/^(?:only|solo|solamente|unicamente)$/.test(body[0]!.n) ? 1 : 0, hit.at));
      const before = own(front.rest);
      const after = body.slice(hit.at + hit.used);
      const f = takeFilters([...before, ...after]);
      f.found.unshift(...front.found);
      const some = trimSmall(f.rest);
      // "The latest invoices", "customers in alphabetical order"
      const order = f.rest.length ? readOrder(f.rest.map((w) => w.n)) : null;
      const q = order || some.every((w) => VAGUE.has(w.n)) ? [] : some;
      const filter = f.found.find((id) => l?.filters?.[id]) ?? f.found.find((id) => !["all", "mine"].includes(id));
      if (!q.length) {
        // Without "open", a page name must be said right: people also just talk.
        // Half a word can sound like another page: only a clear name opens before the sentence is over.
        const clear =
          hit.score >= 0.95 && !form?.busy && (!open || namesOf(page).some((x) => x.lang === open.lang && x.w.length === hit.used && x.w.every((w, i) => alike(body[hit.at + i]!.n, w) >= 0.95)));
        if (open || hit.score >= 0.95) {
          const h = { ...done(l && filter ? { do: "list", page, list: l, filter } : { do: "go", page }, open?.lang ?? hit.lang), quick: clear && !order && !BEGUN.has(n.join(" ")) };
          if (!order) return h;
          const noun = body.slice(hit.at, hit.at + hit.used).map((w) => w.n);
          return { ...h, then: [done(sorting(order, f.rest.map((w) => w.n).concat(noun), page), h.lang)] };
        }
      } else if (l?.search && (open ? q.length <= 5 : !form?.busy && hit.score >= 0.95 && whose(front.rest, after, q)))
        return done({ do: "list", page, list: l, q: say(q), filter: filter && l.filters?.[filter] ? filter : undefined, open: true }, open?.lang ?? hit.lang, true);
    }
    if (open) {
      const rest = trimSmall(body);
      const w = rest.map((x) => x.n);
      // "Let me check with him" is talk.
      if (w.length && w.length <= 6 && !w.every((x) => isSmall(x) || /^(with|him|her|them|us|me|you|he|she|they|it|el|ella|ellos)$/.test(x)))
        return done({ do: "press", words: w, said: say(rest), verb: false }, open.lang, true);
    }
  }

  // The words on a button or tab, and nothing else.
  const bare = trimSmall(list).map((w) => w.n);
  if (bare.length && bare.length <= 5 && screen.buttons().some((b) => matchName(bare, b) >= 0.93)) return done({ do: "press", words: bare, said: say(list), verb: true });
  // Only a first name, and there is a card or a row of that person: "Madison".
  if (!form?.busy && bare.length && bare.length < 4 && isName(list) && (screen.own ?? screen.buttons)().some((b) => b.length < 6 && bare.every((w) => b.includes(w))))
    return done({ do: "press", words: bare, said: say(list), verb: true });
  // Only a value: "John Smith", "305 555 0147".
  const value = form?.fields.length && !make && !open && !find && !press && !guard ? form : null;
  // "City Tampa", where nobody asks for a city: say so.
  const none = value && notHere(clean(raw), value);
  if (none) return done(none, said, true);
  const parts = value && bareValue(clean(raw), value, common);
  // "And Parker?", after "how much does Morgan owe me?"
  const same = parts ? null : sameFor(raw, said, before);
  if (same) return done({ do: "answer", ask: same.ask }, same.lang);
  return parts ? { ...done({ do: "fill", parts }, lang, true), sure: true, weak: true } : null;
}
const big = (list: string[]) => list.filter((w) => /[a-z0-9]/.test(w) && !isSmall(w));
const ORDERS = /^(edit|edita|editar|mark|marca|marcar|change|cambia|cambiar|set|update|actualiza|actualizar|pon)$/;
/** "The place where I see my team": words that say nothing about which ones. */
const VAGUE = new Set(
  "place places part section area page screen spot thing things where i we you can could see find look check have get all my our the a who which that is are was works work working people persons person here there everyone everybody everything information info details donde lugar sitio parte seccion pagina pantalla veo vemos ve ver puedo podemos esta estan mi mis nuestro nuestra nuestros nuestras quien quienes trabaja trabajan trabajando aqui gente personas todo toda todos todas informacion datos cosa cosas el la los las que se".split(
    " ",
  ),
);
/** "Martinez's invoices" → Martinez. */
const own = (list: Word[]) => list.map((w, i) => (i === list.length - 1 && /['’]s$/.test(w.o) ? { o: w.o.slice(0, -2), n: w.n.replace(/s$/, "") } : w));
/** "Invoices for the customer", "projects for next year": nobody's name. */
const NOBODY =
  /^(?:next|last|today|tomorrow|yesterday|years?|months?|weeks?|days?|mes|meses|semanas?|anos?|dias?|hoy|manana|ayer|proximo|proxima|pasado|pasada|customers?|clients?|company|business|projects?|jobs?|leads?|clientes?|empresa|compania|proyectos?|trabajos?|obras?|prospectos?|ready|done|listo|listas?|them|him|her|us|me|you)$/;
/** Without "open" or "show me": "unpaid invoices for Parker", "Parker's invoices". All the rest is a name. */
function whose(before: Word[], after: Word[], name: Word[]): boolean {
  if (!name.length || name.length > 3 || endDate(name) || name.some((w) => VAGUE.has(w.n) || isSmall(w.n) || NOBODY.test(w.n))) return false;
  const small = (list: Word[]) => list.every((w) => isSmall(w.n));
  const rest = takeFilters(after).rest;
  if (/['’]s$/.test(before.at(-1)?.o ?? "")) return small(rest) && trimSmall(before).length === name.length;
  return small(before) && /^(?:for|of|from|de|del|para)$/.test(rest[0]?.n ?? "") && trimSmall(rest.slice(1)).length === name.length;
}
const NEW = new Set(["new", "nuevo", "nueva", "another", "otro", "otra"]);
/** "Open a new customer", "abre un nuevo cliente", "go to new lead": making one. */
function newAfter(n: string[]): { used: number; lang: Lang } | null {
  const open = verb("open", n);
  if (!open) return null;
  let at = open.used;
  while (at < n.length - 1 && isSmall(n[at]!)) at++;
  return /^(new|nuevo|nueva)$/.test(n[at] ?? "") && at < n.length - 1 ? { used: at, lang: open.lang } : null;
}

/** Would a person bet on it? Long names, or words of commands inside a name, mean something else was meant. */
function certain(c: Command): boolean {
  const odd = (list: string[], most: number) => list.length > most || list.some((w) => (EN_ONLY.has(w) || ES_ONLY.has(w)) && !isSmall(w));
  if (c.do === "press") return c.verb;
  if (c.do === "list") return !c.q || !odd(words(c.q), 3);
  if (c.do === "find") return !odd(words(c.q), 4);
  const values = (parts: Part[]) => parts.every((p) => LONG.has(p.kind) || p.kind === "phone" || p.kind === "email" || p.value.length <= 7);
  if (c.do === "fill") return values(c.parts);
  if (c.do === "alter") return true;
  if (c.do === "edit") return values(c.parts) && !odd(words(c.target.q ?? ""), 4);
  if (c.do === "delete" || c.do === "mark") return !odd(words(c.target.q ?? ""), 4);
  if (c.do === "add") return true;
  if (c.do === "create")
    return (
      (c.what.dated || c.what.forIs === "text"
        ? c.lead.length <= 14
        : !odd(
            c.lead.map((w) => w.n),
            5,
          )) && values(c.parts)
    );
  return true;
}

/** The same box twice: the later one counts ("phone … no, phone …"). */
const latest = (parts: Part[]) =>
  parts.filter(
    (p, i) => !parts.slice(i + 1).some((q) => (p.in ?? []).join(" ") === (q.in ?? []).join(" ") && (p.kind ? q.kind === p.kind && q.half === p.half : q.label.join(" ") === p.label.join(" "))),
  );

function newRecord(what: Create, all: Word[], called: Word[]): Command {
  // The lines of an invoice come last.
  const items = what.forIs === "customer" && !what.dated ? itemsOf(all) : null;
  if (items?.parts.length) {
    const made = newRecord(what, items.rest, called);
    return made.do === "create" ? { ...made, parts: [...made.parts, ...items.parts] } : made;
  }
  // "A note call back on Monday": what is said is its text, and no name.
  const text = what.dated || what.forIs === "text" || what.id.startsWith("/admin/notes:");
  // "A task called call the supplier": what comes is its text.
  const rest = text && /^(called|named|titled|llamado|llamada|titulado|titulada)$/.test(all[0]?.n ?? "") && all.length > 1 ? all.slice(1) : all;
  // "A customer call John Smith" is "called"; "a task call the supplier" really is a call.
  const heard = rest[0]?.n === "call" && !text ? [{ o: "called", n: "called" }, ...rest.slice(1)] : rest;
  // "A task for this customer": the one on the screen.
  let own: Word[] = [];
  let said = heard;
  const near = what.from ? heard.findIndex((w) => ["for", "para"].includes(w.n)) : -1;
  for (let size = 3; near >= 0 && size > 0; size--) {
    const who = heard.slice(near + 1, near + 1 + size);
    if (who.length < size || !isPronoun(who.map((w) => w.n)) || (size === 1 && !/^(him|her|them|el|ella)$/.test(who[0]!.n))) continue;
    own = who;
    said = [...heard.slice(0, near), ...heard.slice(near + 1 + size)];
    break;
  }
  const cut = cutParts(said, [], true, !text);
  const parts = [...cut.parts];
  if (own.length) parts.push({ label: ["customer"], kind: "customer", value: own });
  let lead = cut.lead;
  // "An estimate for this customer for a new deck 4500 dollars"
  if (own.length && LINES.has(what.id) && lead.length && !/^(called|named|titled|llamad[oa]|titulad[oa])$/.test(lead[0]!.n)) {
    const more = deal(what, [...own, ...(/^(for|para|title|titled|subject|titulo|asunto)$/.test(lead[0]!.n) ? [] : [{ o: "for", n: "for" }]), ...lead]);
    parts.push(...more.parts.filter((p) => !parts.some((q) => q.kind && q.kind === p.kind)));
    lead = [];
  }
  // "…for Smith", "…para Smith"
  const forAt = lead.findIndex((w) => ["for", "para"].includes(w.n));
  if (forAt >= 0 && forAt < lead.length - 1 && !endDate(lead.slice(forAt))?.rest.every((w) => isSmall(w.n))) {
    const value = lead.slice(forAt + 1);
    if (what.forIs === "customer") {
      const dated = what.dated ? endDate(value) : null;
      const more = deal(what, dated ? dated.rest : value);
      if (more.who.length) parts.push({ label: ["customer"], kind: "customer", value: more.who });
      parts.push(...more.parts.filter((p) => !parts.some((q) => q.kind && q.kind === p.kind)));
      lead = dated ? [...lead.slice(0, forAt), ...value.slice(dated.rest.length)] : lead.slice(0, forAt);
    } else if (what.forIs === "text" && forAt === 0) lead = value;
  }
  if (what.dated) {
    const d = endDate(lead);
    if (d) {
      parts.push({ label: ["due", "date"], kind: "due", value: lead.slice(d.rest.length) });
      lead = d.rest;
    } else if (!parts.some((p) => p.kind === "due" || p.kind === "date" || p.kind === "start")) {
      const last = parts.at(-1);
      const end = last && endDate(last.value);
      if (last && end && end.rest.length) {
        parts.push({ label: ["due", "date"], kind: "due", value: last.value.slice(end.rest.length) });
        last.value = end.rest;
      }
    }
  }
  // "Gas for the truck 45 dollars yesterday"
  if (what.id === "Expense" && !parts.some((p) => p.kind === "date")) {
    const d = endDate(lead);
    if (d) {
      parts.push({ label: ["date"], kind: "date", value: lead.slice(d.rest.length) });
      lead = d.rest;
    }
  }
  // Money said without the word "amount": "an expense of $250 for gas".
  if (what.forIs === "text" && what.id !== "To-do" && !parts.some((p) => p.kind === "amount")) {
    for (let i = 0; i < lead.length; i++) {
      const num = readNumber(lead.slice(i).map((w) => w.n));
      if (!num || (num.used === 1 && ["one", "un", "una", "uno"].includes(lead[i]!.n))) continue;
      const value = lead.slice(i, i + num.used);
      let end = i + num.used;
      while (end < lead.length && ["dollars", "dollar", "bucks", "dolares", "dolar", "pesos", "usd"].includes(lead[end]!.n)) end++;
      parts.push({ label: ["amount"], kind: "amount", value });
      lead = [...lead.slice(0, i), ...lead.slice(end)];
      break;
    }
  }
  // "Una cita con Pérez": the whole thing is its title.
  if (what.dated && lead.length > 1 && ["with", "con"].includes(lead[0]!.n)) lead = [...called, ...lead];
  while (lead.length && (isSmall(lead[0]!.n) || ["that", "que", "called", "named", "para"].includes(lead[0]!.n))) lead = lead.slice(1);
  while (lead.length && isSmall(lead.at(-1)!.n)) lead = lead.slice(0, -1);
  // "New ticket the gate is broken": what it is about, and nobody's name.
  if (what.id === "Ticket" && lead.length) {
    parts.push({ label: ["title"], kind: "title", value: lead });
    lead = [];
  }
  const home = parts.some((p) => p.kind === "city") ? { lead, parts: [] } : from(what, lead);
  return { do: "create", what, lead: home.lead, parts: latest([...home.parts, ...parts]) };
}

/* ------------------------------------------------------------------ has the sentence ended? */

const HALF = new Set(
  "the a an my first last to for of from with and or is called named at on in by set find search show open create add new called customer lead el la los las un una de del para por con y o a al en se que llamado llamada llama cliente prospecto busca abre crea agrega pon nuevo nueva mis su phone telefono email correo name nombre number numero address direccion dot punto arroba dollars wait espera perdon sorry mean digo anyway but because pero entonces many much cuantos cuantas cuanto drop actually then luego um uh eh".split(
    " ",
  ),
);
/**
 * The last word asks for more ("find…", "llamado…"): "half", wait longer. Names and notes may go on after
 * a breath: "open". A command like "go back" is "whole": act at once.
 */
export function sounds(text: string, free = false): "half" | "open" | "whole" {
  const list = words(text);
  const last = list.at(-1);
  if (!last) return "half";
  if (list.length === 1 && (SENTENCES.has(last) || !HALF.has(last))) return "whole";
  if (HALF.has(last)) return "half";
  // A phone number that is not complete yet.
  const digits = /((?:\d[\s-]*)+)$/.exec(plain(text))?.[1]?.replace(/\D/g, "");
  if (digits && /(phone|telefono|celular|cell|mobile)/.test(plain(text)) && digits.length < 10) return "half";
  return free ? "open" : "whole";
}
