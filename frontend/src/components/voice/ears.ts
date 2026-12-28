/**
 * Voice commands, part 7: the ears. The browser's own speech recognition turns speech into words,
 * free and without a key. Left alone it waits seconds before it calls a sentence finished, so on a
 * computer we also listen to the loudness: a short quiet moment after speech ends the sentence.
 * There the same sound also goes to two recognisers at once, English and Spanish, so nobody has to
 * say which language they speak. The words that make a command win.
 *
 * People and the CRM take turns. While it speaks the ears are closed, so it never hears itself, and
 * they open as soon as it has finished. To cut in, people press the ball.
 */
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
  /** The CRM ended with these very words only a blink ago: it may still be the loudspeaker. */ mine?: boolean;
};
export type Trouble = "denied" | "no-mic" | "offline" | "unsupported";
/** `of`: the sentence these words belong to. The next one can begin before the last one is over. */
export type EarEvents = {
  /** Which take is the right one, and how long to wait after a pause (see `sounds` in understand.ts). */
  judge: (takes: Take[], of: object) => { at: number; sounds: "half" | "open" | "whole" };
  /** Words so far. `quiet` 1: a breath, it may already be the whole sentence; 2: most likely it is. */
  onWords: (take: Take, quiet: 0 | 1 | 2, of: object) => void;
  onSentence: (takes: Take[], of: object) => void;
  onLevel?: (level: number) => void;
  onTrouble: (trouble: Trouble) => void;
};

/** Quiet time that ends a sentence, in ms. With the loudness meter we know it is quiet; without it we only see that no new words came. */
const PAUSE = { meter: { peek: 160, rest: 400, whole: 300, open: 750, half: 1400 }, words: { peek: 420, rest: 750, whole: 750, open: 1700, half: 2500 } };

/** The last word of a sentence comes in about this long after it was spoken. */
const LATE = 380;
/** After its last word a loudspeaker needs a moment to be silent, in ms: on top of how late it sounds here, or where nobody can measure that. */
const TAIL = { more: 60, unknown: 300, most: 900 };
/** Nobody answers sooner than this after the CRM's last word: the last word comes in later than it is spoken. */
const BLINK = 700;
/** A loudspeaker this late, like a television over the air, is still speaking when the ears are open again. */
const FAR = 800;
/** Words that come in sooner after the ears are open again were spoken before that. In ms. */
const SOONEST = 250;
/** Loud for this long, and no words: a fan or a radio, and nobody who talks to the CRM. In ms. */
const NOISE = 1500;

type Ear = {
  rec: Recognition;
  lang: Lang;
  finals: string[][];
  sure: number[];
  words: string;
  read: string[];
  /** When the first word came in. */ since: number;
  changedAt: number;
  heardAt: number;
  over: boolean;
};
/** One sentence, heard by one or two recognisers. */
type Turn = { ears: Ear[]; startedAt: number; peeked: string; rested: string; ending: number; done: boolean; /** It heard the CRM after all. */ spoiled?: boolean };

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
  /** What the recognisers get of it. It can be silent while the loudness is still measured. */
  private track: MediaStreamTrack | null = null;
  private audio: AudioContext | null = null;
  private meter: AnalyserNode | null = null;
  private timer = 0;
  private open = false;
  private starts = 0;
  private useTrack = true;
  private loudAt = 0;
  private floor = 0.004;
  private fails = 0;
  /** The room is never quiet: only the words tell when somebody has finished. */
  private noisy = false;
  /** When words came in last. */
  private wordsAt = 0;
  /** The CRM is speaking: nothing is listened to. */
  private held = false;
  private freeing: { timer: number; then: () => void } | null = null;
  /** What it said last, and when that was over. */
  private last: { lang: Lang; text: string; to: number } | null = null;
  /** When its voice began, until the microphone hears it, and how much later that was the last times. */
  private voiceAt = 0;
  private late: number[] = [];
  /** This browser goes on listening when its sound is off: then nothing listens while the CRM speaks. */
  private leaky = false;
  /** When the ears were opened after it had spoken. */
  private freedAt = 0;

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
    const mine = ++this.starts;
    // Phones give the microphone to one listener at a time, so there we go without the meter.
    const computer = !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)) && /Chrom/.test(navigator.userAgent);
    if (computer && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        // Paused while the browser was still asking for the microphone.
        if (!this.open || mine !== this.starts) return stream.getTracks().forEach((t) => t.stop());
        this.stream = stream;
        this.track = stream.getAudioTracks()[0]?.clone() ?? null;
        if (this.track) this.track.enabled = !this.held;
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
    this.track?.stop();
    void this.audio?.close().catch(() => {});
    this.stream = this.track = this.audio = this.meter = null;
    const { freeing } = this;
    if (!freeing) return;
    window.clearTimeout(freeing.timer);
    this.freeing = null;
    this.held = false;
    freeing.then();
  }

  /** Listen in these languages from the next word on. */
  speak(langs: Lang[]) {
    if (langs.join() === this.langs.join()) return;
    this.langs = langs;
    if (!this.turn) return;
    drop(this.turn);
    this.listen();
  }

  /** The CRM starts to say this. */
  hold(said: { lang: Lang; text: string }) {
    if (this.freeing) window.clearTimeout(this.freeing.timer);
    this.freeing = null;
    this.last = { ...said, to: 0 };
    this.voiceAt = 0;
    // "Let me check", and then the answer: still closed.
    if (this.held) return;
    this.held = true;
    if (this.track) this.track.enabled = false;
    if (this.turn) drop(this.turn);
    this.turn = null;
    // Where we have the sound ourselves they already listen, to silence: then not even the first word of the answer is lost.
    this.listen();
  }
  /** Its voice can be heard from now on. */
  sounding() {
    const now = performance.now();
    this.voiceAt = this.meter && now - this.loudAt > 200 ? now : 0;
  }
  /** It has finished. `then`: the ears are open again. */
  release(then: () => void) {
    if (this.freeing) window.clearTimeout(this.freeing.timer);
    if (this.last && !this.last.to) this.last.to = performance.now();
    // It said a whole answer and the microphone heard nothing: headphones. "Done." may only be on its way.
    const unheard = this.voiceAt ? performance.now() - this.voiceAt : 0;
    if (unheard > TAIL.most) this.late = [];
    this.voiceAt = 0;
    const free = () => {
      this.freeing = null;
      this.held = false;
      this.freedAt = performance.now();
      if (this.track) this.track.enabled = true;
      if (this.turn?.spoiled) {
        drop(this.turn);
        this.turn = null;
      }
      if (!this.turn) this.listen();
      then();
    };
    if (!this.held) return then();
    if (!this.open) return free();
    const known = this.meter && (this.late.length > 0 || !unheard || unheard > TAIL.most);
    const tail = known ? Math.min(TAIL.most, this.lag + TAIL.more) : TAIL.unknown;
    this.freeing = { timer: window.setTimeout(free, tail), then };
  }
  /** How late its loudspeaker sounds, in ms. A door that slams is no loudspeaker, so the shortest of the last times counts. */
  private get lag() {
    return this.late.length ? Math.min(...this.late) : 0;
  }

  /** The person has finished: nothing they said still waits, and it is quiet for this long. */
  calm(breath: number) {
    if (!this.open || this.held) return true;
    if (this.closing.size || this.turn?.ears.some((ear) => ear.words)) return false;
    const now = performance.now();
    return now - Math.max(this.wordsAt, this.meter && !this.noisy ? this.loudAt : 0) > breath || now - this.wordsAt > NOISE + breath;
  }

  private takes(turn: Turn): Take[] {
    // The other language's recogniser heard the same loudspeaker, and wrote down something else.
    const mine = turn.ears.some((ear) => this.mine(ear));
    return turn.ears.map((ear) => (mine ? { ...takeOf(ear), mine } : takeOf(ear)));
  }
  private mine({ lang, words, since }: Ear) {
    const { last, lag } = this;
    if (!last?.to || last.lang !== lang || !words || since - last.to > (lag > FAR ? lag + 2 * BLINK : BLINK)) return false;
    return ` ${plain(last.text)}`.endsWith(` ${plain(words)}`);
  }

  private listen() {
    if (!this.open || (this.held && !(this.both && this.track && !this.leaky))) return;
    const now = performance.now();
    const turn: Turn = { ears: [], startedAt: now, peeked: "", rested: "", ending: 0, done: false };
    this.turn = turn;
    for (const lang of this.both ? this.langs : this.langs.slice(0, 1)) this.hear(turn, lang);
  }

  private hear(turn: Turn, lang: Lang) {
    const rec = new (maker()!)();
    const ear: Ear = { rec, lang, finals: [], sure: [], words: "", read: [], since: 0, changedAt: performance.now(), heardAt: 0, over: false };
    turn.ears.push(ear);
    rec.lang = LOCALE[lang];
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 4;
    rec.onresult = (e) => {
      if (turn.done) return;
      this.fails = 0;
      if (this.held) {
        turn.spoiled = true;
        // The person's own last words can still come in; those belong to the sentence before.
        if (turn === this.turn) this.leaky = true;
        return;
      }
      // It began to listen while the CRM was speaking, and these words are from then.
      if (!ear.words && turn.startedAt < this.freedAt && performance.now() - this.freedAt < SOONEST) {
        this.leaky = true;
        drop(turn);
        this.turn = null;
        return this.listen();
      }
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
      ear.changedAt = this.wordsAt = performance.now();
      const takes = this.takes(turn);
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
      const own = this.both ? this.track : null;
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
      if (level > Math.max(0.008, this.floor * 3)) {
        this.loudAt = now;
        if (this.voiceAt) this.late = [...this.late.slice(-2), now - this.voiceAt];
        this.voiceAt = 0;
      }
      // The ball moves with the person's voice; the CRM's own has its beats.
      this.on.onLevel?.(this.held ? 0 : Math.min(1, level * 9));
    }
    if (this.held) return;
    if (now - this.loudAt > 300) this.noisy = false;
    for (const turn of this.closing) {
      // One is ready and right: do not wait long for the other. And some browsers never answer stop().
      const right = turn.ears[this.on.judge(this.takes(turn), turn).at];
      if (now - turn.ending > (right?.over ? 200 : 2500)) this.deliver(turn);
    }
    const turn = this.turn;
    if (!turn) return;
    const takes = this.takes(turn);
    if (!takes.some((t) => t.texts.length)) return;
    const { at, sounds } = this.on.judge(takes, turn);
    const ear = turn.ears[at]!;
    if (!takes[at]!.texts.length) return;
    if (this.meter && now - this.loudAt < 300 && now - ear.heardAt > NOISE) this.noisy = true;
    const meter = this.meter && !this.noisy;
    const pause = meter ? PAUSE.meter : PAUSE.words;
    const quiet = meter ? Math.min(now - this.loudAt, (now - ear.changedAt) * 2 + 120) : now - ear.changedAt;
    // "Open customer…" may still become "open customer Parker": the last word is on its way.
    const more = meter && ear.changedAt < this.loudAt && now - this.loudAt < LATE;
    if (quiet >= pause.peek && !more && turn.peeked !== ear.words) {
      turn.peeked = ear.words;
      this.on.onWords(takes[at]!, 1, turn);
    }
    if (sounds === "open" && quiet >= pause.rest && turn.rested !== ear.words) {
      turn.rested = ear.words;
      this.on.onWords(takes[at]!, 2, turn);
    }
    // Without the meter, the same words coming in again are the only sign that somebody still speaks.
    if (quiet >= pause[sounds] && (meter || now - ear.heardAt >= pause.peek)) this.finish(turn);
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
