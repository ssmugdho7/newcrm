/**
 * Voice commands, part 12: the mouth. It says every answer out loud, with a voice the computer or
 * phone already has: free, and without a key. It waits until the person has finished, and then it
 * has the word: the ears are closed until it is done.
 */
import type { Lang } from "./words";

const KEEP = { quiet: "voice:quiet", speed: "voice:speed", volume: "voice:volume", voice: (lang: Lang) => `voice:voice:${lang}` };
export const kept = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* only for this visit then */
  }
};
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

export const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
/** What the browsers call "1" is a little slow for an answer. */
const PACE = 1.05;

/** Toys and very old voices that come with a Mac. */
const TOYS =
  /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;
const PLEASANT = /samantha|ava|allison|susan|zoe|evan|nathan|joelle|noelle|aria|jenny|guy|paulina|angelica|juan|monica|mónica|marisol|paloma|dalia|google/i;
/** Voices made with a neural network: these sound like a person. */
const NATURAL = /premium|enhanced|natural|neural|siri/i;
/** The ones that come with Windows sound like a machine; the browser's own online voice is much better. */
const OLD = /microsoft (?!.*natural)|espeak/i;
const PLACE: Record<Lang, RegExp[]> = { en: [/^en[-_]US/i, /^en/i], es: [/^es[-_](US|MX|419)/i, /^es/i] };
type VoiceLike = Pick<SpeechSynthesisVoice, "lang" | "name" | "localService" | "default">;
/** The voices for a language, the best first. One on the device itself starts at once, and what it says goes nowhere: that counts, too. */
export function voicesFor<V extends VoiceLike>(all: V[], lang: Lang): V[] {
  const score = (v: V) =>
    (PLACE[lang][0]!.test(v.lang) ? 3 : 0) +
    (v.localService ? 6 : 0) +
    (TOYS.test(v.name) ? -20 : 0) +
    (NATURAL.test(v.name) ? 9 : 0) +
    (OLD.test(v.name) ? -6 : 0) +
    (PLEASANT.test(v.name) ? 2 : 0) +
    (v.default ? 1 : 0);
  return all.filter((v) => PLACE[lang][1]!.test(v.lang) && !TOYS.test(v.name)).sort((a, b) => score(b) - score(a));
}
export const bestVoice = <V extends VoiceLike>(all: V[], lang: Lang): V | null => voicesFor(all, lang)[0] ?? all.find((v) => PLACE[lang][1]!.test(v.lang)) ?? null;

const digits = (text: string) => text.split("").join(" ");
/** Spanish voices read "$" as pesos and the comma as a decimal point. */
const dollars = (line: string) =>
  line.replace(/(-?)\$\s?(\d[\d,]*)(?:\.(\d\d))?/g, (_, minus: string, whole: string, cents?: string) => {
    const n = whole.replace(/,/g, "");
    const few = Number(cents ?? 0);
    return `${minus ? "menos " : ""}${n} ${n === "1" ? "dólar" : "dólares"}${few ? ` con ${few} ${few === 1 ? "centavo" : "centavos"}` : ""}`;
  });
/** The line on the screen, the way a person would say it. */
export function aloud(line: string, lang: Lang = "en"): string {
  return (
    (lang === "es" ? dollars(line) : line)
      .replace(/[“”"«»…✓✗]/g, " ")
      .replace(/\s·\s(?=\p{Ll})/gu, ", ")
      .replace(/\s·\s/g, ". ")
      .replace(/^New: /, "New ")
      .replace(/:(?=\s)/g, ",")
      // A phone number digit by digit, not "three hundred and five".
      .replace(/(?:\+?1[ -]?)?\(?\b(\d{3})\)?[ -.]?(\d{3})[ -.]?(\d{4})\b/g, (_, a: string, b: string, c: string) => [a, b, c].map(digits).join(", "))
      .replace(/\b(ending in|terminado en) (\d{4})\b/g, (_, before: string, end: string) => `${before} ${digits(end)}`)
      .replace(/\s+([.,?!])/g, "$1")
      .replace(/[,.]*([.?!])/g, "$1")
      .replace(/\s+/g, " ")
      .trim()
  );
}
const LONGEST = 220;
const sentencesOf = (text: string) => {
  const all: string[] = [];
  for (const part of text.match(/[^.?!]+(?:[.?!]+(?=\s|$)|[.?!](?=\S)[^.?!]*)*[.?!]*/g) ?? []) {
    const s = part.trim();
    // The "2." of a list belongs to what comes after it.
    if (/^\d+\.$/.test(all.at(-1) ?? "")) all[all.length - 1] += ` ${s}`;
    else if (s) all.push(s);
  }
  return all;
};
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
/** Letters a voice says in a second at normal speed: for voices that do not tell which word they are at. */
const LETTERS = 14.5;
export type Saying = { text: string; lang: Lang };
export type MouthEvents = {
  /** The person has finished, and it is quiet for so many ms. */ calm: (breath: number) => boolean;
  /** It starts to say this, or is done (null). `first`: only a word before the answer. */ on: (saying: (Saying & { first: boolean }) | null) => void;
  /** Its voice can be heard from now on. */ begun?: () => void;
  /** How much has been said, 0 to 1. `sure`: the voice tells it word by word. `first`: only of a word before the answer. */ read?: (part: number, sure?: boolean, first?: boolean) => void;
  /** One word more: the light moves with it. */ beat?: (strength: number) => void;
};
type Job = Saying & { /** "Let me check": the answer waits until this is said. */ first: boolean; /** How long it is quiet before this is said, in ms. */ breath: number };
/** A breath in the middle of what somebody says is shorter than this. */
const BREATH = 500;

export class Mouth {
  /** Kept, because Chrome forgets to say that it is done when nobody holds on to it. */
  private now: SpeechSynthesisUtterance | null = null;
  private job: Job | null = null;
  /** Waits until the person has finished. */
  private due: Job | null = null;
  private after: Job | null = null;
  private next = 0;
  private guard = 0;
  private pulse = 0;
  private said = new Map<string, number>();
  /** Online voices that did not answer: not again in this visit. */
  private deaf = new Set<string>();
  quiet = kept(KEEP.quiet) === "1";
  speed = SPEEDS.find((s) => String(s) === kept(KEEP.speed)) ?? 1;
  volume = Math.min(1, Math.max(0, Number(kept(KEEP.volume) ?? 1) || 0));

  constructor(private events: MouthEvents) {
    // Chrome loads its voices only when they are asked for.
    if (canSpeak()) speechSynthesis.getVoices();
  }

  /** It is speaking, or about to. */
  get speaking() {
    return this.job !== null || this.due !== null;
  }

  mute(quiet: boolean) {
    this.quiet = quiet;
    if (quiet) this.hush();
    store(KEEP.quiet, quiet ? "1" : null);
  }
  setSpeed(speed: number) {
    this.speed = speed as (typeof SPEEDS)[number];
    store(KEEP.speed, speed === 1 ? null : String(speed));
  }
  setVolume(volume: number) {
    this.volume = Math.min(1, Math.max(0, volume));
    store(KEEP.volume, this.volume === 1 ? null : String(this.volume));
  }
  /** The voices people can choose from. */
  voices(lang: Lang) {
    return canSpeak() ? voicesFor(speechSynthesis.getVoices(), lang) : [];
  }
  voice(lang: Lang): SpeechSynthesisVoice | null {
    const all = canSpeak() ? speechSynthesis.getVoices().filter((v) => !this.deaf.has(v.voiceURI)) : [];
    const own = kept(KEEP.voice(lang));
    return all.find((v) => v.voiceURI === own) ?? bestVoice(all, lang);
  }
  /** The one somebody picked, if it is still there. */
  chosen(lang: Lang): string | null {
    const own = kept(KEEP.voice(lang));
    return this.voices(lang).some((v) => v.voiceURI === own) ? own : null;
  }
  setVoice(lang: Lang, uri: string | null) {
    store(KEEP.voice(lang), uri);
    if (uri) this.deaf.delete(uri);
  }

  /**
   * Say this as soon as nobody is speaking. The newest answer replaces the one before. False: it will not be said.
   * `first`: only a word before the answer. `whole`: also what was said a moment ago. `breath`: how long it has to be quiet before.
   */
  say(line: string, lang: Lang, { first = false, whole = false, breath = BREATH } = {}): boolean {
    const wait = this.job?.first && !first;
    if (!wait) this.hush();
    const all = sentencesOf(aloud(line, lang));
    if (!all.length || this.quiet || !canSpeak()) return false;
    const now = Date.now();
    const fresh = whole ? all : all.filter((s, i) => i === 0 || now - (this.said.get(s) ?? 0) > FRESH);
    const job = { text: fresh.join(" "), lang, first, breath };
    if (wait) this.after = job;
    else this.wait(job);
    return true;
  }

  private wait(job: Job) {
    const since = performance.now();
    this.due = job;
    const look = () => {
      // Whoever goes on speaking for so long does not wait for this answer any more.
      if (performance.now() - since > 5000) {
        this.due = null;
        this.events.read?.(1);
        return this.events.on(null);
      }
      if (!this.events.calm(job.breath)) return void (this.next = window.setTimeout(look, 50));
      this.start(job);
    };
    // Chrome loses a line that follows a cut-off one at once. And a second answer may come right after the first.
    this.next = window.setTimeout(look, 80);
  }

  private start(job: Job) {
    const voice = this.voice(job.lang);
    // Online voices stop by themselves after a quarter of a minute: they get one sentence at a time.
    const pieces = voice && !voice.localService ? sentencesOf(job.text) : [job.text];
    this.due = null;
    this.job = job;
    for (const s of sentencesOf(job.text)) this.said.set(s, Date.now());
    this.events.on({ text: job.text, lang: job.lang, first: job.first });
    this.events.read?.(0, false, job.first);
    this.piece(job, pieces, 0, 0, voice);
  }

  private piece(job: Job, pieces: string[], at: number, before: number, voice: SpeechSynthesisVoice | null) {
    const text = pieces[at]!;
    const line = new SpeechSynthesisUtterance(text);
    line.lang = voice?.lang ?? (job.lang === "es" ? "es-US" : "en-US");
    if (voice) line.voice = voice;
    line.rate = PACE * this.speed;
    line.volume = this.volume;
    let begun = 0;
    /** When the voice last told which word it is at. Some never do. */
    let told = 0;
    /** How often in a row the browser said that it is not speaking any more. -1: it never said that it is. */
    let silent = -1;
    let waited = 0;
    const read = (letters: number) => this.events.read?.(Math.min(1, (before + letters) / Math.max(1, job.text.length)), told > 0, job.first);
    const over = () => {
      if (this.now !== line) return;
      this.quietDown();
      if (at + 1 < pieces.length) return this.piece(job, pieces, at + 1, before + text.length + 1, voice);
      this.done();
    };
    // Some browsers have no voice at all and never say so, and some forget to say that it is over.
    const cut = (ms: number) => {
      window.clearTimeout(this.guard);
      this.guard = window.setTimeout(() => {
        if (this.now !== line) return;
        const online = voice && !voice.localService && !begun;
        // A large voice is still being loaded, or the CRM is speaking in another tab: its turn comes.
        if (!begun && !online && voice && speechSynthesis.speaking && waited++ < 2) return cut(3000);
        this.now = null;
        window.clearInterval(this.pulse);
        speechSynthesis.cancel();
        if (!online) {
          if (at + 1 >= pieces.length) return this.done();
          return void (this.next = window.setTimeout(() => this.job === job && this.piece(job, pieces, at + 1, before + text.length + 1, voice), 80));
        }
        // This voice comes over the internet and does not answer: one of the device's own takes over.
        this.deaf.add(voice.voiceURI);
        this.next = window.setTimeout(() => this.job === job && this.piece(job, pieces, at, before, this.voice(job.lang)), 80);
      }, ms);
    };
    line.onend = over;
    line.onerror = (e) => {
      if (this.now === line && voice && !voice.localService && /network|synthesis/.test(e.error)) return cut(0);
      over();
    };
    line.onboundary = (e) => {
      if (this.now !== line || (e.name && e.name !== "word")) return;
      told = performance.now();
      const word = /^\S*/.exec(text.slice(e.charIndex))![0].length;
      read(e.charIndex + word);
      // The last word. The ears wait for the end of it, also when the browser forgets to tell: but "$5,995" takes a while.
      if (e.charIndex + word >= text.length) cut(2500 + (word * 300) / this.speed);
      this.events.beat?.(0.45 + Math.min(0.45, word * 0.06));
    };
    line.onstart = () => {
      begun = performance.now();
      if (!at) this.events.begun?.();
      // Numbers are much longer when they are spoken.
      cut(4000 + (text.length * 110 + (text.match(/\d/g)?.length ?? 0) * 250) / this.speed);
      let beats = 0;
      window.clearInterval(this.pulse);
      this.pulse = window.setInterval(() => {
        if (this.now !== line) return;
        // Some browsers forget to say that it is over.
        silent = speechSynthesis.speaking ? 0 : silent < 0 ? -1 : silent + 1;
        if (silent > 5) return over();
        if (performance.now() - told < 1500) return;
        read(((performance.now() - begun) / 1000) * LETTERS * PACE * this.speed);
        if (beats++ % 2 === 0) this.events.beat?.(0.4 + 0.4 * Math.abs(Math.sin(beats * 1.9)));
      }, 95);
    };
    this.now = line;
    cut(voice && !voice.localService ? 2200 : 3000);
    speechSynthesis.speak(line);
  }

  private quietDown() {
    window.clearTimeout(this.guard);
    window.clearInterval(this.pulse);
    this.now = null;
  }
  private done() {
    this.quietDown();
    this.events.read?.(1, false, this.job?.first);
    this.job = null;
    const next = this.after;
    this.after = null;
    // "Let me check." The answer is already here: it goes on speaking.
    if (next) this.wait(next);
    else this.events.on(null);
  }

  /** Stop speaking, also what was about to be said. */
  hush() {
    window.clearTimeout(this.next);
    const { job, speaking } = this;
    this.after = this.due = this.job = null;
    if (job) {
      this.quietDown();
      speechSynthesis.cancel();
    }
    if (speaking) this.events.on(null);
  }
}
