/**
 * Voice commands, part 7: the ears. The browser's own speech recognition turns speech into words,
 * free and without a key. Left alone it waits seconds before it calls a sentence finished, so on a
 * computer we also listen to the loudness: a short quiet moment after speech ends the sentence.
 * There the same sound also goes to two recognisers at once, English and Spanish, so nobody has to
 * say which language they speak. The words that make a command win.
 */
import { ALONE, Echo, pieces, spokenOver, withoutEcho, type Line } from "./echo";
import { plain, type Lang } from "./words";

type Alternative = { transcript: string; confidence: number };
type Result = { isFinal: boolean; length: number; [i: number]: Alternative };
type ResultEvent = Event & { resultIndex: number; results: { length: number; [i: number]: Result } };
type Recognition = EventTarget & {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: (track?: MediaStreamTrack) => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: Event & { error: string }) => void) | null;
  onresult: ((e: ResultEvent) => void) | null;
};

function maker(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => Recognition) | undefined;
}
export const canHear = () => Boolean(maker());

const LOCALE: Record<Lang, string> = { en: "en-US", es: "es-US" };

/** One recogniser's hearing of the sentence. `sure` is 0–1 and only known at the end. */
export type Take = {
  lang: Lang;
  texts: string[];
  sure: number;
  /** What it read a moment earlier, with as many words: sometimes that had the name right. */ before?: string[];
  /** Heard while the CRM itself was speaking; its own words are taken out. */ echo?: boolean;
  /** The CRM said these very words itself a moment ago, and this computer hears itself. */ mine?: boolean;
};
export type Trouble = "denied" | "no-mic" | "offline" | "unsupported";
/** `of`: the sentence these words belong to. The next one can begin before the last one is over. */
export type EarEvents = {
  /** Which take is the right one, and how long to wait after a pause (see `sounds` in understand.ts). */
  judge: (takes: Take[], of: object) => { at: number; sounds: "half" | "open" | "whole" };
  /** Words so far. `quiet` 1: a breath, it may already be the whole sentence; 2: most likely it is. */
  onWords: (take: Take, quiet: 0 | 1 | 2, of: object) => void;
  onSentence: (takes: Take[], of: object) => void;
  /** Is this really a command? `strict`: it may also be the CRM's own voice, misheard. */
  real: (text: string, lang: Lang, strict: boolean) => boolean;
  /** Somebody speaks up while the CRM is speaking. */
  onSpeakUp: () => void;
  onLevel?: (level: number) => void;
  onTrouble: (trouble: Trouble) => void;
};

/** Quiet time that ends a sentence, in ms. With the loudness meter we know it is quiet; without it we only see that no new words came. */
const PAUSE = { meter: { peek: 160, rest: 400, whole: 300, open: 750, half: 1400 }, words: { peek: 420, rest: 750, whole: 750, open: 1700, half: 2500 } };

/** Words come in at most this long after they were spoken, in ms. */
const LAG = 1200;
/** …and for something that cannot be undone. */
const LONG_LAG = 4000;
/** Words the CRM just said itself: after this much silence they are an answer, for of its own voice the rest would have come in, too. */
const SETTLED = 500;
/** Nobody answers sooner than this: words that come in so soon after the CRM's last one are its own. */
const BLINK = 250;
/** So long after its last word a loudspeaker is really silent. */
const TAIL = 120;
/** The last word of a sentence comes in about this long after it was spoken. */
const LATE = 380;

/** False when a whole line was spoken and nothing of it came back: headphones, or a browser that takes it out. It stays so on the next page. */
let leaks = true;

type Ear = {
  rec: Recognition;
  lang: Lang;
  finals: string[][];
  sure: number[];
  words: string;
  read: string[];
  /** When the first word came in, and every piece of the words since. */ since: number;
  times: number[];
  changedAt: number;
  heardAt: number;
  over: boolean;
  /** What the person said while the CRM was speaking, without its words. */ person?: string;
};
/** One sentence, heard by one or two recognisers. */
type Turn = { ears: Ear[]; startedAt: number; peeked: string; rested: string; ending: number; done: boolean };

const size = (text: string) => text.split(" ").length;
const takeOf = (ear: Ear): Take => ({
  lang: ear.lang,
  texts: ear.finals.length ? combine(ear.finals) : ear.words ? [ear.words] : [],
  before: ear.read.filter((t) => t !== ear.words && size(t) === size(ear.words)),
  sure: ear.sure.length ? ear.sure.reduce((a, b) => a + b, 0) / ear.sure.length : 0,
});

export class Ears {
  private turn: Turn | null = null;
  /** Sentences that are over, waiting for their last word. */
  private closing = new Set<Turn>();
  private stream: MediaStream | null = null;
  private audio: AudioContext | null = null;
  private meter: AnalyserNode | null = null;
  private timer = 0;
  private open = false;
  private starts = 0;
  private useTrack = true;
  private loudAt = 0;
  private floor = 0.004;
  private fails = 0;
  private echo = new Echo();
  /** Safari gives the sound to one of them at a time: it does not listen while the CRM speaks. */
  private readonly onePerTime = typeof navigator !== "undefined" && !/Chrom|Android|Firefox/.test(navigator.userAgent);
  private judged = new Map<string, boolean>();

  /** Two languages: both at once where the browser can, else the first one. */
  constructor(
    private langs: Lang[],
    private on: EarEvents,
  ) {}

  /** True when both languages are heard at the same time. */
  get both() {
    return this.useTrack && this.stream !== null;
  }

  async start() {
    if (!maker()) return this.on.onTrouble("unsupported");
    this.open = true;
    this.fails = 0;
    this.echo.clear();
    const mine = ++this.starts;
    // Phones give the microphone to one listener at a time, so there we go without the meter.
    const computer = !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)) && /Chrom/.test(navigator.userAgent);
    if (computer && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        // Paused while the browser was still asking for the microphone.
        if (!this.open || mine !== this.starts) return stream.getTracks().forEach((t) => t.stop());
        this.stream = stream;
        this.audio = new AudioContext();
        this.meter = this.audio.createAnalyser();
        this.meter.fftSize = 1024;
        this.audio.createMediaStreamSource(stream).connect(this.meter);
        void this.audio.resume();
      } catch (e) {
        if (!this.open || mine !== this.starts) return;
        const name = (e as DOMException)?.name;
        this.open = false;
        return this.on.onTrouble(name === "NotFoundError" || name === "NotReadableError" ? "no-mic" : "denied");
      }
    }
    this.listen();
    window.clearInterval(this.timer);
    this.timer = window.setInterval(this.watch, 40);
  }

  stop() {
    this.open = false;
    window.clearInterval(this.timer);
    for (const turn of [this.turn, ...this.closing]) if (turn) drop(turn);
    this.turn = null;
    this.closing.clear();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.audio?.close().catch(() => {});
    this.stream = this.audio = this.meter = null;
  }

  /** Listen in these languages from the next word on. */
  speak(langs: Lang[]) {
    if (langs.join() === this.langs.join()) return;
    this.langs = langs;
    if (!this.turn) return;
    drop(this.turn);
    this.listen();
  }

  /** The CRM starts to say this, or is done (null). */
  saying(what: Line | null) {
    const over = this.echo.saying(what);
    // What counts as a command changes with what is on the page and with what it asks.
    this.judged.clear();
    const same = this.turn?.ears.filter((ear) => ear.lang === over?.lang) ?? [];
    if (over && over.to - over.from > 2000 && same.length) leaks = same.some((ear) => withoutEcho(ear.words, over.words.join(" ")).hits > 1);
    if (!this.onePerTime) return;
    if (this.turn) drop(this.turn);
    this.turn = null;
    if (!what) window.setTimeout(() => !this.echo.now && !this.turn && this.listen(), TAIL);
  }
  reached(part: number, sure = false) {
    this.echo.reached(part, sure);
  }
  /** Nobody is speaking, and nothing that was said still waits. */
  get calm() {
    if (!this.open) return true;
    return !this.closing.size && !(this.turn && this.takes(this.turn).some((t) => t.texts.length)) && (!this.meter || performance.now() - this.loudAt > 250);
  }

  /** What the person said, without the CRM's own voice. */
  private takes(turn: Turn): Take[] {
    return turn.ears.map((ear) => {
      const take = takeOf(ear);
      const text = take.texts[0];
      if (!text) return take;
      // Who began to listen when the CRM was silent cannot hear it.
      const own = this.echo.since(Math.max(ear.since - LAG, turn.startedAt - TAIL));
      if (!own.length) return this.mine(text, ear, turn) ? { ...take, mine: true } : take;
      const found = this.apart(take, ear, turn, own);
      const said = found?.texts[0];
      const clear = (t: string | undefined) => Boolean(t && this.real(t, ear.lang, true));
      // "Thank you", and then the word it was just at: "gracias proyecto".
      const { person = "" } = ear;
      const more = said?.startsWith(`${person} `) && ALONE.test(plain(person)) ? said.slice(person.length + 1) : "";
      const itself = own.filter((o) => o.lang === ear.lang).map((o) => o.text);
      if (more && clear(person) && !withoutEcho(more, itself.join(" ")).rest) return { ...take, texts: [person], before: [], echo: true, mine: this.mine(person, ear, turn) };
      // Somebody spoke up and it is silent now, but its last words still come in after theirs: "2 matches Parker for".
      if (ear.person && !clear(said)) {
        const at = ` ${text} `.lastIndexOf(` ${ear.person} `);
        const kept = at < 0 ? undefined : [text.slice(at), ear.person].find(clear);
        if (kept) return { ...take, texts: [kept], before: [], echo: true, mine: this.mine(kept, ear, turn) };
      }
      if (said && (clear(said) || !clear(ear.person))) ear.person = said;
      return found ?? { ...take, texts: [], before: [] };
    });
  }
  /** The person's words apart from what the CRM was saying, or null when they are all its own. */
  private apart(take: Take, ear: Ear, turn: Turn, own: Line[]): Take | null {
    const text = take.texts[0]!;
    const same = own.filter((o) => o.lang === ear.lang);
    const said = same.map((o) => o.text).join(" ");
    const times = same.flatMap((o) => o.times ?? []);
    if (!said) {
      // In the other language the CRM's voice is heard as words that mean nothing. Much more than it said comes from a person.
      const most = own.reduce((sum, o) => sum + o.text.length, 0) * 1.5 + 8;
      return text.length > most || (size(text) > 1 && this.real(text, ear.lang, true)) ? { ...take, before: [], echo: true } : null;
    }
    const cut = take.texts.map((t) => withoutEcho(t, said, ear.times, times));
    const { rest, doubt, whole, hits } = cut[0]!;
    // "Customers owe you open the invoices are overdue": the words of both, mixed.
    const over = spokenOver(text, said, ear.times, times).find((t) => this.real(t, ear.lang, true));
    if (over && (!rest || over.endsWith(` ${rest}`) || !this.real(rest, ear.lang, true))) return { ...take, texts: [over], before: [], echo: true, mine: this.mine(over, ear, turn) };
    if (!rest) {
      if (hits > 2) leaks = true;
      if (!leaks) return this.real(text, ear.lang, true) ? { ...take, before: [], echo: true, mine: false } : null;
      // "Parker", right after "…or Parker Household?" What came in while it was speaking was its own voice, also when not all of it was heard.
      const theirs = whole || this.echo.now || performance.now() - ear.changedAt < SETTLED ? "" : this.later(text, ear);
      if (!theirs || size(theirs) > 4 || !this.real(theirs, ear.lang, true)) return null;
      return { ...take, texts: theirs === text ? take.texts : [theirs], before: [], echo: true, mine: true };
    }
    if ((doubt || size(rest) === 1) && !this.real(rest, ear.lang, doubt)) return null;
    return { ...take, texts: [...new Set(cut.map((c) => c.rest).filter(Boolean))], before: [], echo: true, mine: !whole && this.mine(rest, ear, turn) };
  }
  /** The words that came in after the CRM was silent again. */
  private later(text: string, ear: Ear) {
    const from = this.echo.over + BLINK;
    const first = pieces(text).find((_, i) => (ear.times[Math.min(i, ear.times.length - 1)] ?? 0) > from);
    return first ? text.split(/\s+/).slice(first.at).join(" ") : "";
  }
  private mine(text: string, ear: Ear, turn: Turn) {
    return leaks && this.echo.since(Math.max(ear.since - LONG_LAG, turn.startedAt - TAIL)).some((own) => own.lang === ear.lang && !withoutEcho(text, own.text).rest);
  }
  private real(text: string, lang: Lang, strict: boolean) {
    const key = `${lang}${strict}${text}`;
    if (this.judged.size > 200) this.judged.clear();
    if (!this.judged.has(key)) this.judged.set(key, this.on.real(text, lang, strict));
    return this.judged.get(key)!;
  }

  private listen() {
    if (!this.open || (this.onePerTime && this.echo.now)) return;
    const now = performance.now();
    const turn: Turn = { ears: [], startedAt: now, peeked: "", rested: "", ending: 0, done: false };
    this.turn = turn;
    for (const lang of this.both ? this.langs : this.langs.slice(0, 1)) this.hear(turn, lang);
  }

  private hear(turn: Turn, lang: Lang) {
    const rec = new (maker()!)();
    const ear: Ear = { rec, lang, finals: [], sure: [], words: "", read: [], since: 0, times: [], changedAt: performance.now(), heardAt: 0, over: false };
    turn.ears.push(ear);
    rec.lang = LOCALE[lang];
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 4;
    rec.onresult = (e) => {
      if (turn.done) return;
      this.fails = 0;
      let text = ear.finals.map((f) => f[0]).join(" ");
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) {
          ear.finals.push(Array.from({ length: r.length }, (_, k) => r[k]!.transcript.trim()).filter(Boolean));
          ear.sure.push(r[0]!.confidence);
          text = ear.finals.map((f) => f[0]).join(" ");
        } else text += " " + r[0]!.transcript;
      }
      text = text.replace(/\s+/g, " ").trim();
      ear.heardAt = performance.now();
      if (!text || text === ear.words) return;
      if (ear.words) ear.read = [...ear.read.slice(-7), ear.words];
      else ear.since = performance.now();
      ear.words = text;
      ear.changedAt = performance.now();
      const count = pieces(text).length;
      ear.times = Array.from({ length: count }, (_, i) => ear.times[i] ?? ear.changedAt);
      const takes = this.takes(turn);
      if (!takes.some((t) => t.texts.length)) return;
      if (this.echo.now) this.on.onSpeakUp();
      const at = this.on.judge(takes, turn).at;
      if (!turn.ending && turn.ears[at] === ear) this.on.onWords(takes[at]!, 0, turn);
    };
    rec.onerror = (e) => {
      if (turn.done || !this.open) return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") return this.fail(this.stream ? "unsupported" : "denied");
      // This browser cannot hear twice at once, or not from our microphone.
      if (e.error === "aborted" && this.both) this.useTrack = false;
      else if (e.error === "audio-capture") {
        if (this.both) this.useTrack = false;
        else this.fail("no-mic");
      } else if (e.error === "network" || e.error === "language-not-supported") {
        // One hiccup is normal; more in a row means this browser cannot do it now.
        if (++this.fails >= 5) this.fail(navigator.onLine ? "unsupported" : "offline");
      }
    };
    rec.onend = () => {
      ear.over = true;
      if (turn.done || !this.open) return;
      if (turn.ending) return turn.ears.every((x) => x.over) ? this.deliver(turn) : undefined;
      if (turn.ears.some((x) => x.words)) return this.finish(turn);
      // Nobody spoke for a while: a fresh start.
      drop(turn);
      if (this.turn !== turn) return;
      this.turn = null;
      window.setTimeout(() => !this.turn && this.listen(), performance.now() - turn.startedAt < 400 ? 500 : 0);
    };
    try {
      const own = this.both ? this.stream!.getAudioTracks()[0] : undefined;
      if (own) rec.start(own);
      else rec.start();
    } catch {
      this.useTrack = false;
      drop(turn);
      this.turn = null;
      window.setTimeout(() => !this.turn && this.listen(), 400);
    }
  }

  private fail(trouble: Trouble) {
    this.stop();
    this.on.onTrouble(trouble);
  }

  /** The sentence is over: get its last words, and already listen to the next one where that is possible. */
  private finish(turn: Turn) {
    if (turn.ending) return;
    turn.ending = performance.now();
    this.closing.add(turn);
    for (const ear of turn.ears)
      if (!ear.over)
        try {
          ear.rec.stop();
        } catch {
          ear.over = true;
        }
    if (this.both) this.listen();
    else this.turn = null;
    if (turn.ears.every((x) => x.over)) this.deliver(turn);
  }

  private deliver(turn: Turn) {
    if (turn.done) return;
    const takes = this.takes(turn);
    drop(turn);
    this.closing.delete(turn);
    if (!this.turn) this.listen();
    if (takes.some((t) => t.texts.length)) this.on.onSentence(takes, turn);
  }

  private watch = () => {
    const now = performance.now();
    if (this.meter) {
      const data = new Float32Array(this.meter.fftSize);
      this.meter.getFloatTimeDomainData(data);
      let sum = 0;
      for (const x of data) sum += x * x;
      const level = Math.sqrt(sum / data.length);
      // Learn how loud the room is; speech is clearly above it.
      this.floor = level < this.floor ? this.floor * 0.9 + level * 0.1 : Math.min(0.02, this.floor * 1.002 + 0.000002);
      if (level > Math.max(0.008, this.floor * 3)) this.loudAt = now;
      this.on.onLevel?.(Math.min(1, level * 9));
    }
    for (const turn of this.closing) {
      // One is ready and right: do not wait long for the other. And some browsers never answer stop().
      const right = turn.ears[this.on.judge(this.takes(turn), turn).at];
      if (now - turn.ending > (right?.over ? 200 : 2500)) this.deliver(turn);
    }
    const turn = this.turn;
    if (!turn) return;
    const takes = this.takes(turn);
    if (!takes.some((t) => t.texts.length)) {
      // The CRM has spoken and nobody said anything: listen afresh, in both languages.
      const ended = this.echo.over;
      if (this.echo.now) return;
      // Nothing was heard since: at once. Else what was heard may still become an answer.
      const silent = this.meter && this.audio?.state === "running" && this.loudAt < ended + TAIL;
      const heardAt = silent ? ended : Math.max(ended, this.meter ? this.loudAt : 0, ...turn.ears.map((x) => x.changedAt));
      if (now - heardAt < (silent ? 2 * TAIL : this.both ? SETTLED + 150 : 2500)) return;
      // Where only one listens at a time, it does not have to begin again for nothing.
      if (!turn.ears.some((x) => x.words) && (!this.both || ended < turn.startedAt)) return;
      drop(turn);
      return this.listen();
    }
    const { at, sounds } = this.on.judge(takes, turn);
    const ear = turn.ears[at]!;
    if (!takes[at]!.texts.length) return;
    const pause = this.meter ? PAUSE.meter : PAUSE.words;
    const quiet = this.meter ? Math.min(now - this.loudAt, (now - ear.changedAt) * 2 + 120) : now - ear.changedAt;
    // "Open customer…" may still become "open customer Parker": the last word is on its way.
    const more = this.meter && ear.changedAt < this.loudAt && now - this.loudAt < LATE;
    if (quiet >= pause.peek && !more && turn.peeked !== ear.words) {
      turn.peeked = ear.words;
      this.on.onWords(takes[at]!, 1, turn);
    }
    if (sounds === "open" && quiet >= pause.rest && turn.rested !== ear.words) {
      turn.rested = ear.words;
      this.on.onWords(takes[at]!, 2, turn);
    }
    // Without the meter, the same words coming in again are the only sign that somebody still speaks.
    if (quiet >= pause[sounds] && (this.meter || now - ear.heardAt >= pause.peek)) this.finish(turn);
  };
}

function drop(turn: Turn) {
  turn.done = true;
  for (const { rec, over } of turn.ears) {
    rec.onend = rec.onresult = rec.onerror = null;
    if (over) continue;
    try {
      rec.abort();
    } catch {
      /* already over */
    }
  }
}

/** Best guess first, then the browser's other guesses for the same sound. */
function combine(finals: string[][]): string[] {
  const best = finals.map((f) => f[0]).join(" ");
  const out = [best];
  if (finals.length === 1) out.push(...finals[0]!.slice(1));
  else finals.forEach((f, i) => f.slice(1).forEach((alt) => out.push(finals.map((x, k) => (k === i ? alt : x[0])).join(" "))));
  return [...new Set(out)].slice(0, 6);
}
