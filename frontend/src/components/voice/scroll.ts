/**
 * Voice commands, part 24: scrolling, however it is said. "Uhmm scroll down a little bit", "go back up", "keep scrolling",
 * "all the way to the end", "baja un poquito más". Also "school down" and "scroll town", which browsers write for it. Every
 * word of the sentence has to be about that: "go down to the leads" is something else. Pure code.
 */
import { readNumber, type Lang } from "./words";

export type Scroll = {
  do: "scroll";
  /** `on`: the way it went last. */ to: "down" | "up" | "top" | "bottom" | "on";
  /** How far, in heights of the window. Not given: most of one. 0: stay here. */ by?: number;
};
/** `loose`: without the word "scroll", such as "a little more". Where somebody writes a text that is part of the text. */
export type Scrolled = { command: Scroll; lang: Lang; loose: boolean };

const set = (text: string) => new Set(text.split(" "));
type Lexicon = {
  /** Means scrolling, whatever else is said. */ sure: Set<string>;
  /** What browsers write for it: only next to a direction. */ heard: Set<string>;
  /** "Go", "move": only with a direction. */ move: Set<string>;
  down: Set<string>;
  up: Set<string>;
  top: Set<string>;
  bottom: Set<string>;
  little: Set<string>;
  more: Set<string>;
  lot: Set<string>;
  /** All the way. */ all: RegExp;
  /** Says nothing about it. */ rest: Set<string>;
  twice: RegExp;
};
const EN: Lexicon = {
  sure: set("scroll scrolls scrolled scrolling scrol scrow scroller scrolla"),
  heard: set("school schools scrawl crawl roll rolls rolled rolling stroll strolling troll skrull skull scold screw screwed squirrel spiral scrub growl"),
  move: set("go goes going move moves moving come slide"),
  down: set("down downs downward downwards lower below dawn town dumb don"),
  up: set("up upward upwards higher above"),
  top: set("top"),
  bottom: set("bottom end footer"),
  little: set("little bit tiny slightly smidge tad touch gently inch"),
  more: set("more again further farther another other extra additional"),
  lot: set("lot lots much far way"),
  all: /\ball the way\b|\b(?:completely|totally|fully)\b/,
  rest: set(
    "the this that a an it its page screen window list site here there to of on my me us you i we for from over right back very some just now then so and please can could would will want wanna need like let lets say said saying im told ask asked slowly slow quickly quick fast keep keeps kept continue continues start starting begin try okay ok yeah yes no hey well also even still once one time times thanks thank crm few all way whole full half pages screens couple see",
  ),
  twice: /\b(twice|thrice)\b/,
};
const ES: Lexicon = {
  sure: set("scroll scrollea scrollear desplaza desplazar desplazate desplazarte desplazame desplace desliza deslizar deslizate deslizame deslice"),
  heard: set("baja bajar bajale bajate bajame bajando baje bajes bajen bajas sube subir subele subete subeme subiendo suba subas subes"),
  move: set("mueve mover muevete muevela mueveme ve vete ir anda"),
  down: set("abajo"),
  up: set("arriba"),
  top: set("principio comienzo tope inicio"),
  bottom: set("final fin fondo"),
  little: set("poco poquito poquitito poquitico tantito pizca ligeramente"),
  more: set("mas nuevo vez otra otro"),
  lot: set("mucho bastante harto"),
  all: /\bhasta (?:abajo|arriba)\b|\bdel todo\b|\bcompletamente\b/,
  rest: set(
    "el la lo los las un una de del a al en esta este esto pagina pantalla lista hacia para hasta por favor que me te se le ya y si no puedes puede podrias podria quiero quisiera necesito haz hazme hacer sigue seguir siga continua continuar ahora entonces bueno oye dije digo despacio despacito lento rapido rapidito todo toda media medio paginas pantallas veces algo tambien gracias",
  ),
  twice: /$^/,
};
/** In Spanish the word itself says which way. */
const FALLS = /^baj/;
const RISES = /^sub/;
const TIMES = /(?:^| )(\S+) (?:more )?(?:times|veces)\b/;
const PAGES = /(?:^| )(half|media|medio|one|una|full|whole|two|three|four|dos|tres|cuatro|\d) (?:an? |una? )?(?:full |whole )?(?:pages?|screens?|paginas?|pantallas?)\b/;

/** No word for scrolling: only what goes on from the last time, or a direction with how much. */
const ON =
  /^(?:(?:just |and |ok |okay )*(?:an? )?(?:little|tiny|small)?(?: bit)? ?(?:more|further|farther)(?: please| now)?|keep (?:going|on going|it going|moving)|(?:an? )?(?:little )?bit (?:more|further|farther)|un (?:poco|poquito) mas|otro (?:poco|poquito)|tantito mas|sigue asi|sigue bajando|sigue subiendo)$/;
const END = /^(?:hasta (?:el final|el fondo|abajo del todo)|(?:to|all the way to) the (?:very )?(?:end|bottom)(?: of the page)?)$/;
const STAY = /^(?:please )?(?:(?:stop|dont|do not|no more|quit) scroll(?:ing)?|stop (?:right )?there|deja de (?:bajar|subir|desplazar)|no (?:bajes|subas) mas)(?: now| please)?$/;

export function readScroll(said: string[]): Scrolled | null {
  if (!said.length || said.length > 16) return null;
  const text = said.join(" ");
  if (STAY.test(text)) return { command: { do: "scroll", to: "on", by: 0 }, lang: /^(?:deja|no bajes|no subas)/.test(text) ? "es" : "en", loose: false };
  if (END.test(text)) return { command: { do: "scroll", to: "bottom" }, lang: text.startsWith("hasta") ? "es" : "en", loose: true };
  if (said.length > 1 && ON.test(text)) {
    const by = /\b(?:little|bit|tiny|small|poco|poquito|tantito)\b/.test(text) ? LITTLE : undefined;
    const to = /bajando/.test(text) ? "down" : /subiendo/.test(text) ? "up" : "on";
    return { command: { do: "scroll", to, ...(by ? { by } : {}) }, lang: /\b(?:mas|otro|sigue)\b/.test(text) ? "es" : "en", loose: true };
  }
  return read(said, text, EN, "en") ?? read(said, text, ES, "es");
}
/** Less than half of what the window shows, so the eye does not lose the line. */
const LITTLE = 0.3;
const LOT = 2;
const MOST = 0.75;

function read(said: string[], text: string, l: Lexicon, lang: Lang): Scrolled | null {
  const has = (words: Set<string>) => said.some((w) => words.has(w));
  const sure = has(l.sure);
  const heard = has(l.heard);
  const move = has(l.move);
  const known = [l.sure, l.heard, l.move, l.down, l.up, l.top, l.bottom, l.little, l.more, l.lot, l.rest];
  if (!said.every((w) => known.some((k) => k.has(w)) || l.twice.test(w) || readNumber([w]) !== null)) return null;
  // "Town", "don" and "dawn" are only "down" when there is a word for scrolling next to them.
  // "A little lower" may be the voice.
  if (/\bto (?:town|dawn|don)\b/.test(text)) return null;
  const near = (w: string) => !(sure ? null : heard || move ? /^(?:town|dawn|don|dumb)$/ : /^(?:town|dawn|don|dumb|lower|higher|above|below)$/)?.test(w);
  const down = said.some((w) => (l.down.has(w) && near(w)) || FALLS.test(w));
  // "Scroll back" is up again.
  const up = said.some((w) => (l.up.has(w) && near(w)) || RISES.test(w)) || (sure && !down && lang === "en" && said.includes("back"));
  const start = lang === "en" && sure && /\b(?:to|at) the (?:very )?(?:start|beginning)\b/.test(text);
  const [top, bottom] = [has(l.top) || start, has(l.bottom)];
  const little = has(l.little);
  const more = has(l.more);
  const way = top || bottom || down || up;
  // "Roll", "go" and "ve" alone are something else, and so is "the end".
  if (!sure && !(heard && (lang === "es" || down || up)) && !(move && way) && !((down || up) && (little || more))) return null;
  // "Baja la lista" is a download.
  if (!sure && said.includes("lista")) return null;
  // "Ve al inicio" is the first page of the CRM.
  if (top && !sure && !heard && /\b(?:inicio|comienzo)\b/.test(text) && !/\bpagina\b/.test(text)) return null;
  const to: Scroll["to"] = top
    ? "top"
    : bottom
      ? "bottom"
      : l.all.test(text)
        ? up
          ? "top"
          : "bottom"
        : down
          ? "down"
          : up
            ? "up"
            : /\b(?:keep|continue|again|more|sigue|continua|mas)\b/.test(text)
              ? "on"
              : "down";
  const answer = (by?: number): Scrolled => ({ command: { do: "scroll", to, ...(by === undefined ? {} : { by }) }, lang, loose: !sure });
  if (to === "top" || to === "bottom") return answer();
  const page = PAGES.exec(text)?.[1];
  const pages = page ? (/^(?:half|medi[ao])$/.test(page) ? 0.5 : /^(?:one|una|full|whole)$/.test(page) ? 0.9 : (readNumber([page])?.value ?? 1) * 0.9) : 0;
  const many = TIMES.exec(text)?.[1];
  const times = l.twice.test(text) ? (text.includes("thrice") ? 3 : 2) : many ? (/^(?:couple|of)$/.test(many) ? 2 : many === "few" ? 3 : (readNumber([many])?.value ?? 1)) : 1;
  const each = pages || (little ? LITTLE : has(l.lot) ? LOT : 0);
  if (!each && times === 1) return answer();
  return answer(Math.round((each || MOST) * Math.min(20, Math.max(1, times)) * 100) / 100);
}

/* ------------------------------------------------------------------ to something */

const TO =
  /^(?:(?:please|just|now|can you|could you|and|then|ok|okay|i want to|i want you to|puedes|por favor) )*(?:(?:scroll|scrolling|scrolled|school|scrawl|roll|stroll)(?: (?:back|down|up|over|all the way))* (?:to|until|till)(?: (?:you|i|we) (?:see|find|get to|reach))?|(?:baja|bajar|sube|subir|desplazate|desplaza|desliza|deslizate|scroll)(?: (?:hacia )?(?:abajo|arriba))? hasta(?: (?:que veas|encontrar|llegar a))?) (?:(?:the|el|la|los|las|a) )?(.+)$/;
/** "Scroll down to Maria Lopez": how many of the words are before the name. */
export function scrollGoal(said: string[]): { from: number; lang: Lang } | null {
  const text = said.join(" ");
  const hit = TO.exec(text);
  if (!hit) return null;
  return { from: said.length - hit[1]!.split(" ").length, lang: /\bhasta\b/.test(text) ? "es" : "en" };
}
