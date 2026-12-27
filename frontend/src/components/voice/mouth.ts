/**
 * Voice commands, part 12: the mouth. It says every answer out loud, with a voice the computer or
 * phone already has: free, and without a key. The microphone stays open meanwhile and hears that
 * voice too, so this file also tells the CRM's own words from what the person says.
 */
import { alike, plain, type Lang } from "./words";

const SAVED = "voice:quiet";
const savedQuiet = () => {
  try {
    return localStorage.getItem(SAVED) === "1";
  } catch {
    return false;
  }
};
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

/** Toys and very old voices that come with a Mac. */
const TOYS =
  /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;
const PLEASANT = /samantha|ava|allison|susan|zoe|evan|nathan|joelle|noelle|aria|jenny|guy|paulina|angelica|juan|monica|mónica|marisol|paloma|dalia|google/i;
const PLACE: Record<Lang, RegExp[]> = { en: [/^en[-_]US/i, /^en/i], es: [/^es[-_](US|MX|419)/i, /^es/i] };
/** The best voice for a language. One on the device itself comes first: it starts at once, and what it says goes nowhere. */
export function bestVoice<V extends Pick<SpeechSynthesisVoice, "lang" | "name" | "localService" | "default">>(all: V[], lang: Lang): V | null {
  const score = (v: V) =>
    (PLACE[lang][0]!.test(v.lang) ? 3 : 0) +
    (v.localService ? 6 : 0) +
    (TOYS.test(v.name) ? -20 : 0) +
    (/premium|enhanced|natural|siri/i.test(v.name) ? 4 : 0) +
    (PLEASANT.test(v.name) ? 2 : 0) +
    (v.default ? 1 : 0);
  return all.filter((v) => PLACE[lang][1]!.test(v.lang)).sort((a, b) => score(b) - score(a))[0] ?? null;
}

const digits = (text: string) => text.split("").join(" ");
/** The line on the screen, the way a person would say it. */
export function aloud(line: string): string {
  return (
    line
      .replace(/[“”"«»…✓✗]/g, " ")
      .replace(/\s·\s/g, ". ")
      .replace(/^New: /, "New ")
      .replace(/:(?=\s)/g, ",")
      // A phone number digit by digit, not "three hundred and five".
      .replace(/(?:\+?1[ -]?)?\(?\b(\d{3})\)?[ -.]?(\d{3})[ -.]?(\d{4})\b/g, (_, a: string, b: string, c: string) => [a, b, c].map(digits).join(", "))
      .replace(/\s+([.,?!])/g, "$1")
      .replace(/[,.]*([.?!])/g, "$1")
      .replace(/\s+/g, " ")
      .trim()
  );
}
const LONGEST = 300;
const sentencesOf = (text: string) =>
  text
    .match(/[^.?!]+(?:[.?!]+(?=\s|$)|[.?!](?=\S)[^.?!]*)*[.?!]*/g)
    ?.map((s) => s.trim())
    .filter(Boolean) ?? [];
/** An answer of the help chat: its first sentences, without the marks for links and bold. */
export function firstPart(answer: string, longest = LONGEST): { text: string; all: boolean } {
  const clean = answer
    // A line that is only a link is for the eyes.
    .replace(/^\s*(?:[-•*]\s+)?\[[^\]]+\]\([^)]*\)\.?\s*$/gm, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    // "Sales > Credit notes" is a way to go.
    .replace(/(\S)\s+(?:>|→|›)\s+(?=\S)/g, "$1, ")
    .replace(/[*_`#>]+/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/([^.?!:\n])\s*\n+/g, "$1. ")
    .replace(/\s+/g, " ")
    .trim();
  let text = "";
  for (const s of sentencesOf(clean)) {
    if (text && text.length + s.length > longest) return { text, all: false };
    text = `${text} ${s}`.trim();
  }
  return text.length > longest * 1.5 ? { text: `${text.slice(0, longest).replace(/\s+\S*$/, "")}.`, all: false } : { text, all: true };
}

/** What was just said ("Say “save it” when it is right") is not said again right away. */
const FRESH = 60_000;
export type Saying = { text: string; lang: Lang };

export class Mouth {
  /** Kept, because Chrome forgets to say that it is done when nobody holds on to it. */
  private now: SpeechSynthesisUtterance | null = null;
  private next = 0;
  private guard = 0;
  private said = new Map<string, number>();
  private last: Saying | null = null;
  quiet = savedQuiet();

  /** `calm`: nobody is speaking. `on` hears when it starts and stops. */
  constructor(
    private calm: () => boolean,
    private on: (saying: Saying | null) => void,
  ) {
    // Chrome loads its voices only when they are asked for.
    if (canSpeak()) speechSynthesis.getVoices();
  }

  get speaking() {
    return this.now !== null;
  }

  mute(quiet: boolean) {
    this.quiet = quiet;
    if (quiet) this.hush();
    try {
      if (quiet) localStorage.setItem(SAVED, "1");
      else localStorage.removeItem(SAVED);
    } catch {
      /* only for this visit then */
    }
  }

  /** Say this as soon as nobody is speaking. The newest answer replaces the one before. */
  say(line: string, lang: Lang) {
    this.hush();
    const all = sentencesOf(aloud(line));
    if (!all.length || this.quiet || !canSpeak()) return;
    const now = Date.now();
    const fresh = all.filter((s, i) => i === 0 || now - (this.said.get(s) ?? 0) > FRESH);
    this.wait({ text: fresh.join(" "), lang });
  }
  again() {
    this.hush();
    if (this.last && canSpeak()) this.wait(this.last);
    return this.last !== null;
  }

  private wait(what: Saying) {
    const since = performance.now();
    const look = () => {
      // Whoever goes on speaking for so long does not wait for this answer any more.
      if (performance.now() - since > 5000) return;
      if (!this.calm()) return void (this.next = window.setTimeout(look, 50));
      this.start(what);
    };
    // Chrome loses a line that follows a cut-off one at once. And a second answer may come right after the first.
    this.next = window.setTimeout(look, 80);
  }

  private start(what: Saying) {
    const line = new SpeechSynthesisUtterance(what.text);
    const voice = bestVoice(speechSynthesis.getVoices(), what.lang);
    line.lang = voice?.lang ?? (what.lang === "es" ? "es-US" : "en-US");
    if (voice) line.voice = voice;
    line.rate = 1.08;
    const over = () => {
      if (this.now !== line) return;
      window.clearTimeout(this.guard);
      this.now = null;
      this.on(null);
    };
    line.onend = line.onerror = over;
    this.now = line;
    this.last = what;
    for (const s of sentencesOf(what.text)) this.said.set(s, Date.now());
    this.on(what);
    speechSynthesis.speak(line);
    // Some browsers have no voice at all and never say so, and some forget to say that it is over.
    const cut = (ms: number) => {
      window.clearTimeout(this.guard);
      this.guard = window.setTimeout(() => {
        if (this.now !== line) return;
        speechSynthesis.cancel();
        over();
      }, ms);
    };
    cut(3000);
    line.onstart = () => cut(4000 + what.text.length * 110);
  }

  /** Stop speaking, also what was about to be said. */
  hush() {
    window.clearTimeout(this.next);
    if (!this.now) return;
    window.clearTimeout(this.guard);
    this.now = null;
    speechSynthesis.cancel();
    this.on(null);
  }
}

/* ------------------------------------------------------------------ its own words in the microphone */

/** "305-555" is heard for "3 0 5, 5 5 5": numbers are compared digit by digit. `at`: which word of the text it is from. */
const pieces = (text: string) =>
  text.split(/\s+/).flatMap((word, at) =>
    plain(word)
      .split(" ")
      .filter(Boolean)
      .flatMap((w) => (/^\D?[\d.,-]+$/.test(w) ? (w.match(/\d/g) ?? []) : [w]))
      .map((w) => ({ w, at })),
  );
const same = (a: string, b: string) => a === b || alike(a, b) >= 0.75;

/**
 * What is left of the words that were heard after taking out what the CRM itself was saying.
 * `doubt`: it can still be a misheard end of that: "…when it is bright" for "…when it is right".
 */
export function withoutEcho(heard: string, spoken: string): { rest: string; doubt: boolean } {
  const h = pieces(heard);
  const s = pieces(spoken);
  // The best way to lay the first words that were heard along the first words that were spoken.
  type Way = { score: number; hits: number };
  const more = (way: Way, score: number, hits = 0): Way => ({ score: way.score + score, hits: way.hits + hits });
  let row: Way[] = Array.from({ length: s.length + 1 }, (_, i) => ({ score: i * -0.05, hits: 0 }));
  let best = { score: 0, hits: 0, j: 0, i: 0 };
  for (let j = 1; j <= h.length; j++) {
    const now: Way[] = [more(row[0]!, -0.6)];
    for (let i = 1; i <= s.length; i++) {
      const hit = same(h[j - 1]!.w, s[i - 1]!.w);
      const ways = [more(row[i - 1]!, hit ? 1 : -0.4, hit ? 1 : 0), more(row[i]!, -0.6), more(now[i - 1]!, -0.05)];
      now[i] = ways.reduce((a, b) => (b.score > a.score ? b : a));
      if (hit && now[i]!.score >= best.score) best = { ...now[i]!, j, i };
    }
    row = now;
  }
  const texts = heard.split(/\s+/);
  // "Last name Smith" shares a word with "First name, John": that is a person, not an echo.
  if (best.hits < best.j * 0.6 || !best.j) return { rest: heard, doubt: false };
  const from = h[best.j - 1]!.at + 1;
  const rest = texts.slice(from);
  return { rest: rest.join(" "), doubt: rest.length > 0 && h.length - best.j <= s.length - best.i };
}
