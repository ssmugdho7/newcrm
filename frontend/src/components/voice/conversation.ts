/**
 * Voice commands, part 17: the conversation. It listens, finds out what was meant, has it done, and
 * answers. What people see of it is in `view`; voice-bar.tsx draws that.
 */
import { act, barred, outside, suggest, talkBack, type App, type Found, type Outcome } from "./act";
import { hello, takePeriod, type Ask } from "./answers";
import { fromPlan, question } from "./brain";
import { canHear, Ears, type Take, type Trouble } from "./ears";
import { isPronoun } from "./everyday";
import { arrived, boxes, buttons, labels, lastSpot, openChoices, pageThere, pressable, reach, readMenu, readScreen, until, untilThere, wait, windowOnTop, nameOf, tabs } from "./hands";
import { dayBegun } from "./form";
import { isHush, understand } from "./mend";
import { firstPart, kept, Mouth, SPEEDS, store } from "./mouth";
import { nameWords } from "./names";
import { ROWS } from "./stage";
import { isWaiting, soon, still } from "./talk";
import { text, type TextKey } from "./text";
import { languageOf, sounds, type Heard, type Screen } from "./understand";
import { isSmall, toWords, words, type Lang } from "./words";

const KEEP = { language: "voice:language", small: "voice:small" };
export type Choice = Lang | "auto";
const savedChoice = (): Choice => {
  const v = kept(KEEP.language);
  return v === "en" || v === "es" ? v : "auto";
};
/** The microphone goes to sleep after this long without a command. With a form open people look things up in between. */
const FORGOTTEN = 60_000;
const FORGOTTEN_FORM = 180_000;
/** Asleep for this long, or in another tab: then it is over. */
const GONE = 300_000;
/** How long the first half of a sentence waits for the other half, an action can be taken back by "no, I said…", and "and last month?" is understood. */
const HALF_WAITS = 9000;
const REGRET = 25_000;
const RECENT = 90_000;
/** After "Let me check" the person gets the word back this late when no answer comes, in ms. */
const GIVES_UP = 20_000;
/** Filling in a form people stop to think, and go on: it does not talk in between. In ms. */
const THINKS = 1200;
/** An answer without a card goes away after it was said. */
const FADES = 10_000;

/** The language people turned out to speak, kept while they move between screens. */
let learned: Lang | null = null;
const languages = (choice: Choice, speak: Lang): Lang[] => (choice !== "auto" ? [choice] : (learned ?? speak) === "es" ? ["es", "en"] : ["en", "es"]);

const page: Omit<Screen, "offered" | "asked" | "behind" | "here" | "record"> = {
  labels,
  // A person's card counts by the name on it, too.
  buttons: () => pressable(reach()).flatMap((b) => (b.title ? [words(b.text), words(b.title)] : [words(b.text)])),
  tabs: () => tabs().map((b) => ({ w: words(nameOf(b)), to: b.el instanceof HTMLAnchorElement ? b.el.pathname : "" })),
  own: () => pressable().map((b) => words(nameOf(b))),
  submits: () =>
    buttons(reach())
      .filter((b) => b.el instanceof HTMLButtonElement && b.el.type === "submit" && b.el.form)
      .map((b) => words(b.text)),
  last: () => (lastSpot().length ? lastSpot() : null),
  form: readScreen,
  menu: readMenu,
};

/** Every word of it is on one button, card or row here. */
const onScreen = ({ command: c }: Heard) => {
  const name = c.do === "press" ? c.words.filter((w) => !isSmall(w)) : [];
  return name.length > 0 && page.buttons().some((b) => name.every((w) => b.includes(w)));
};

/** The names in a command: what goes in a name's box, and in an e-mail address. */
const namesIn = ({ command: c }: Heard) =>
  ("parts" in c ? c.parts.filter((p) => ["first", "last", "name", "customer", "email", "assigned"].includes(p.kind ?? "")).flatMap((p) => p.value) : []).concat(
    c.do === "create" && !c.what.dated && c.what.forIs !== "text" ? c.lead : [],
  );
/** The same boxes, or the same record: only the names were heard differently. */
const alikeBut = (a: Heard, b: Heard) =>
  a.command.do === b.command.do &&
  JSON.stringify([a.command, a.then?.length], (k, v) => (k === "value" || k === "lead" ? 0 : k === "page" || k === "list" || k === "what" ? v?.id : v)) ===
    JSON.stringify([b.command, b.then?.length], (k, v) => (k === "value" || k === "lead" ? 0 : k === "page" || k === "list" || k === "what" ? v?.id : v));
const bare = (said = "") => words(said).join(" ");
const keyOf = (h: Heard) => JSON.stringify(h.command, (k, v) => (k === "page" || k === "list" || k === "what" ? (v?.id ?? v?.page) : v));

type Sounds = ReturnType<typeof sounds>;
/** "How much did we spend on…" is not over yet, "how much came in" may be, and with "last month" it is. */
function questionSounds(said: string, ask: Ask): Sounds {
  const n = words(said);
  const last = n.at(-1) ?? "";
  if (/^(on|for|from|since|the|this|last|next|and|of|en|de|del|por|para|el|la|este|esta|y)$/.test(last) || (last === "in" && !/^(came|come|comes|coming|money|cash)$/.test(n.at(-2) ?? "")))
    return "half";
  return takePeriod(toWords(said)).period || ["owed", "overdue", "day", "best", "estimates"].includes(ask.about) ? "whole" : "open";
}

export type Power = "starting" | "on" | "paused" | "asleep" | "off";
export type View = {
  /** The language of the last sentence. */ lang: Lang;
  choice: Choice;
  power: Power;
  trouble: Trouble | null;
  /** The person's own words. */ heard: string;
  /** Words are coming in right now. */ hearing: boolean;
  working: boolean;
  speaking: boolean;
  reply: Outcome | null;
  /** How much of it has been said, 0 to 1. */ read: number;
  sheet: "examples" | "settings" | null;
  /** Nothing was asked yet. */ fresh: boolean;
  /** Something was just saved. */ done: boolean;
  quiet: boolean;
  speed: number;
  volume: number;
  small: boolean;
};
export type Events = { close: () => void; level: (loud: number) => void; beat: (loud: number) => void };

export class Conversation {
  /** The pages change while people walk through the CRM, so this is given anew. */
  app: App;
  events: Events = { close: () => {}, level: () => {}, beat: () => {} };
  readonly mouth: Mouth;
  private view: View;
  private listeners = new Set<() => void>();
  private ears: Ears | null = null;
  private readonly screen: Screen;

  /** What "the first one", "save it" and "yes, delete it" mean now. */
  private choices?: Found[];
  private save = false;
  private agree?: Outcome["agree"];
  /** It asked whether to save. */ private asks = false;
  private doIt?: Outcome["doIt"];
  private all?: { title: string; href: string };
  private asked?: { ask: Ask; at: number };
  /** It had to ask "which one?" in the middle: what comes after the choice. */
  private later?: { choices: Found[]; steps: Heard["command"][] };
  /** What can be put back, newest last. `turn`: the sentence it belongs to. */
  private undos: Array<{ turn: number; at: number; undo: () => Promise<boolean> }> = [];
  /** Counts the sentences. */
  private turn = 0;
  /** Words that were not a whole command yet: "open the…" */
  private rest?: { text: string; at: number };
  /** For the AI: the command before this one. */
  private before = "";

  /** Commands at work. A form may be on its way. */
  private busy = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private jobs = 0;
  /** "Stop": this job and the ones before it, and what was said meanwhile. */
  private halted = 0;
  private halts = 0;
  /** What was done before a sentence was over: its first command, and the form that was opened for it. `from`: the page it was said on. `first`: how its words were understood there. */
  private readonly did = new WeakMap<object, { early?: string; form?: string; from?: string; first?: { said: string; lang: Lang; h: Heard } }>();
  /** That page, while the sentence is read: "open the invoices" means only the open ones once the invoices are there. */
  private from?: string;
  /** Counts the answers: one that comes late is not said over a newer one. */
  private answers = 0;
  /** How much of what is said is on the screen: choices are read out too. */
  private shown = 1;
  /** The last answer that was not about how loud or how fast the voice is, for "repeat that". */
  private told?: { out: Outcome; lang: Lang };

  private alive = 0;
  /** When the CRM was silent again. */
  private spoke = 0;
  private away = 0;
  /** Sentences in a row that were nothing for the CRM, and whether it said so. */
  private strange = 0;
  private aside = false;
  private misses = 0;
  private judgedLast: { of: string; is: ReturnType<Conversation["judge"]> & { sounds: Sounds } } | null = null;
  private timers: Partial<Record<"tick" | "words" | "fade" | "soon" | "still" | "done" | "forget" | "sample" | "turn", number>> = {};
  /** It said "Let me check": it still has the word, until the answer is said. */
  private waits = false;
  private waitedAt = 0;

  constructor(
    app: App,
    /** The language of the screens; people may talk in either one. */
    private readonly speak: Lang,
  ) {
    this.app = app;
    const choice = savedChoice();
    this.mouth = new Mouth({
      calm: (breath) => this.ears?.calm(breath) ?? true,
      // People and the CRM take turns: it listens again when it has finished.
      on: (saying) => {
        this.alive = Date.now();
        if (saying) {
          this.never("words");
          this.never("turn");
          this.waits = saying.first;
          if (saying.first) this.waitedAt = Date.now();
          this.set({ speaking: true, hearing: false });
          return this.ears?.hold(saying);
        }
        this.spoke = Date.now();
        if (!this.waits || !(this.busy || this.view.working)) return this.yours();
        this.set({ speaking: false });
        this.after("turn", GIVES_UP, () => this.yours());
      },
      begun: () => this.ears?.sounding(),
      read: (part, _sure, first) => {
        if (!first) this.set({ read: Math.min(1, part / this.shown) });
      },
      beat: (loud) => this.events.beat(loud),
    });
    this.view = {
      lang: choice === "auto" ? (learned ?? speak) : choice,
      choice,
      power: "starting",
      trouble: null,
      heard: "",
      hearing: false,
      working: false,
      speaking: false,
      reply: null,
      read: 1,
      sheet: null,
      fresh: true,
      done: false,
      quiet: this.mouth.quiet,
      speed: this.mouth.speed,
      volume: this.mouth.volume,
      small: kept(KEEP.small) === "1",
    };
    this.screen = {
      ...page,
      here: () => this.from ?? location.pathname,
      // A lead or a task opens over its list.
      record: () => /\/\d+/.test(this.from ?? location.pathname) || /[?&]open=\d/.test(location.search),
      // "And the phone?" is a question, and no choice.
      offered: () => (this.choices ?? []).map((c) => (c.heard || c.leave || (c.href && !outside(c.href)) ? words(c.title) : [])),
      asked: () => (this.asked && Date.now() - this.asked.at < RECENT ? this.asked.ask : null),
      behind: () => this.all !== undefined,
    };
  }

  /** It has said what it had to say: now the person has the word. */
  private yours() {
    this.never("turn");
    this.waits = false;
    const over = () => {
      this.set({ speaking: this.mouth.speaking });
      this.fade();
    };
    if (this.ears) this.ears.release(over);
    else over();
  }
  /** Nothing is on its way any more, and nothing is being said. */
  private settle() {
    if (this.waits && !this.busy && !this.view.working && !this.mouth.speaking) this.yours();
  }

  get = () => this.view;
  subscribe = (then: () => void) => {
    this.listeners.add(then);
    return () => void this.listeners.delete(then);
  };
  private set(change: Partial<View>) {
    if ((Object.keys(change) as Array<keyof View>).every((key) => Object.is(change[key], this.view[key]))) return;
    this.view = { ...this.view, ...change };
    for (const then of this.listeners) then();
  }
  private after(name: keyof Conversation["timers"], ms: number, then: () => void) {
    window.clearTimeout(this.timers[name]);
    this.timers[name] = window.setTimeout(then, ms);
  }
  private never(...names: Array<keyof Conversation["timers"]>) {
    for (const name of names) window.clearTimeout(this.timers[name]);
  }

  /* ---------------------------------------------------------------- the microphone */

  start() {
    this.ears = new Ears(languages(this.view.choice, this.speak), {
      judge: (takes, of) => this.judged(takes, of),
      onWords: (take, quiet, of) => this.onWords(take, quiet, of),
      onSentence: (takes, of) => this.onSentence(takes, of),
      onLevel: (loud) => this.events.level(loud),
      onTrouble: (trouble) => {
        this.set({ trouble, power: "off", reply: null, hearing: false });
        this.events.level(0);
      },
    });
    void this.wake();
    this.timers.tick = window.setInterval(this.tick, 1000);
    document.addEventListener("visibilitychange", this.seen);
  }
  end() {
    window.clearInterval(this.timers.tick);
    this.never("words", "fade", "soon", "still", "done", "forget", "sample", "turn");
    document.removeEventListener("visibilitychange", this.seen);
    this.answers++;
    this.halted = this.jobs;
    this.mouth.hush();
    this.ears?.stop();
    this.ears = null;
  }

  async wake() {
    const { ears } = this;
    if (!ears) return;
    this.alive = Date.now();
    this.away = 0;
    if (!canHear()) return this.set({ power: "off", trouble: "unsupported" });
    this.set({ power: "starting", trouble: null });
    await ears.start();
    if (this.view.power === "starting" && this.ears === ears) this.set({ power: "on" });
  }
  /** The microphone is off, and it stays on the screen. */
  sleep(power: "paused" | "asleep") {
    this.ears?.stop();
    this.mouth.hush();
    if (this.waits) this.yours();
    this.events.level(0);
    this.rest = undefined;
    this.alive = Date.now();
    this.set({ power, hearing: false, ...(this.view.reply ? {} : { heard: "" }) });
  }

  private tick = () => {
    const quiet = Date.now() - this.alive;
    const { power, speaking, working } = this.view;
    if (speaking || working || document.hidden) return;
    if (power === "on" && quiet > (readScreen().busy ? FORGOTTEN_FORM : FORGOTTEN)) this.sleep("asleep");
    // Out of the way after a while.
    else if (power === "paused" && quiet > FORGOTTEN) this.set({ power: "asleep" });
    else if (power === "asleep" && quiet > GONE) this.events.close();
  };
  /** In another tab the microphone is off. Back within a few minutes: go on. */
  private seen = () => {
    if (document.hidden) {
      if (this.view.power !== "on" && this.view.power !== "starting") return;
      this.sleep("asleep");
      this.away = Date.now();
    } else if (this.away) {
      const long = Date.now() - this.away > GONE;
      this.away = 0;
      // Phones want a tap before a page may listen again.
      if (long) this.events.close();
      else if (this.view.power === "asleep" && window.matchMedia("(pointer: fine)").matches) void this.wake();
    }
  };

  /** The ball was pressed: the one thing that makes sense now. */
  press() {
    const { speaking, hearing, working, power, lang } = this.view;
    if (speaking && !hearing) {
      this.waits = false;
      this.mouth.hush();
    } else if (working) this.halt(lang);
    else if (power === "on") this.sleep("paused");
    else if (power !== "starting") void this.wake();
  }

  /* ---------------------------------------------------------------- settings */

  sound(on: boolean) {
    this.mouth.mute(!on);
    this.set({ quiet: !on, read: 1 });
  }
  setSpeed(speed: number, lang = this.view.lang, line?: string) {
    this.mouth.setSpeed(speed);
    this.set({ speed });
    this.answer({ line: line ?? text(lang, "sample"), tone: "ok" }, lang, true);
  }
  setVolume(volume: number, line?: string, lang = this.view.lang) {
    this.mouth.setVolume(volume);
    this.set({ volume: this.mouth.volume });
    // The slider: say something when it stands still.
    this.after("sample", line ? 0 : 350, () => this.answer({ line: line ?? text(lang, "sample"), tone: "ok" }, lang, true));
  }
  setVoice(uri: string | null) {
    this.mouth.setVoice(this.view.lang, uri);
    this.answer({ line: text(this.view.lang, "sample"), tone: "ok" }, this.view.lang, true);
  }
  setSmall(small: boolean) {
    store(KEEP.small, small ? "1" : null);
    this.set({ small });
  }
  setLanguage(choice: Choice) {
    store(KEEP.language, choice === "auto" ? null : choice);
    learned = null;
    this.ears?.speak(languages(choice, this.speak));
    this.set({ choice, lang: choice === "auto" ? this.speak : choice });
  }
  show(sheet: View["sheet"]) {
    this.set({ sheet });
  }
  /** The cross of a card. */
  dismiss() {
    if (this.view.sheet) return this.set({ sheet: null });
    this.mouth.hush();
    this.choices = this.all = undefined;
    this.set({ reply: null, heard: "" });
  }

  /* ---------------------------------------------------------------- answering */

  /** Show what happened, and say it. `aside`: about the voice itself, so the card and the choices stay. `whole`: say all of it once more. `breath`: see mouth.ts. */
  answer(out: Outcome, lang: Lang, aside = false, whole = false, breath?: number) {
    const mine = ++this.answers;
    this.never("soon", "still", "fade");
    if (out.later) {
      // The help chat is thinking. Its answer is said, and shown here too.
      this.set({ reply: null, working: true, lang, fresh: false });
      this.patient(lang);
      return void out.later.then((full) => {
        if (mine !== this.answers) return;
        const { text: part, all } = firstPart(full);
        const said = part ? languageOf(words(part), lang) : lang;
        this.set({ working: this.busy > 0 });
        this.answer({ line: part ? `${part}${all ? "" : ` ${text(said, "rest")}`}` : out.line, tone: "ok" }, said);
      });
    }
    // Nothing to say about it, such as scrolling.
    if (!out.line && !out.choices && !out.card) return this.forget();
    const old = aside ? this.view.reply : null;
    const few = out.choices && out.choices.length <= 4 ? out.choices.map((c, i) => ` ${i + 1}, ${c.title}.`).join("") : "";
    // All of the choices, also when some of them were read out a moment ago.
    const spoken = this.mouth.say(out.line + few, lang, { whole: whole || few !== "", breath });
    if (!aside) this.told = { out, lang };
    this.shown = out.line.length / (out.line.length + few.length);
    this.set({ lang, fresh: false, speaking: this.mouth.speaking, read: spoken ? 0 : 1, reply: old ? { ...old, line: out.line, tone: out.tone } : out });
    if (out.done) {
      this.set({ done: true });
      this.after("done", 1800, () => this.set({ done: false }));
    }
    if (spoken) return;
    this.fade();
    this.settle();
  }
  /** What was said and answered goes away by itself, unless it still waits for the person. */
  private fade() {
    this.after("fade", FADES, () => {
      const { reply, speaking } = this.view;
      if (speaking || !reply || reply.card || reply.choices?.length || reply.save || reply.agree) return;
      this.set({ reply: null, heard: "" });
    });
  }
  /** Nobody likes to talk to a silence: a word when it takes a moment. */
  private patient(lang: Lang) {
    this.after("soon", 900, () => this.mouth.say(soon(lang), lang, { first: true }));
    this.after("still", 7000, () => this.mouth.say(still(lang), lang, { first: true }));
  }

  /** "Stop": what it is saying, else what it is doing. False when there was nothing to stop. */
  private halt(lang: Lang): boolean {
    // "Stop" to a voice that has just finished means only that.
    const talking = this.view.speaking || Date.now() - this.spoke < 2500;
    this.mouth.hush();
    if (!this.busy && !this.view.working) return talking;
    this.halted = this.jobs;
    this.halts++;
    this.turn++;
    this.set({ working: false });
    this.answer({ line: text(lang, "halted"), tone: "ok" }, lang);
    return true;
  }

  /** Put back everything the last sentence did. */
  private undo = async () => {
    const turn = this.undos.at(-1)?.turn;
    let any = false;
    while (this.undos.length && this.undos.at(-1)!.turn === turn) any = (await this.undos.pop()!.undo()) || any;
    return any;
  };

  /* ---------------------------------------------------------------- doing */

  /** `started`: the first command already ran while the sentence was still being said. `instead`: it goes further, or not as far. */
  run(h: Heard, started = false, instead = false) {
    this.alive = Date.now();
    const { command: c, lang } = h;
    const aside = (line: string) => this.answer({ line, tone: "ok" }, lang, true);
    const tell = (key: TextKey) => text(lang, key);
    // About the voice itself. What is on the page, and what was offered, stays.
    switch (c.do) {
      case "stop":
        return this.events.close();
      case "halt":
        return this.halt(lang) ? undefined : this.events.close();
      case "pause":
        return this.sleep("paused");
      case "size":
        return this.setSmall(c.small);
      case "help":
        aside(tell("hereExamples"));
        return this.set({ sheet: "examples" });
      case "settings":
        aside(tell("hereSettings"));
        return this.set({ sheet: "settings" });
      case "sound":
        this.sound(c.on);
        return aside(tell(c.on ? "spoken" : "silent"));
      case "speed": {
        const now = SPEEDS.findIndex((s) => s === this.mouth.speed);
        const next = c.by ? SPEEDS[now + c.by] : 1;
        return next ? this.setSpeed(next, lang, tell(c.by > 0 ? "faster" : c.by < 0 ? "slower" : "normal")) : aside(tell(c.by > 0 ? "fastest" : "slowest"));
      }
      case "volume": {
        const next = Math.round((this.mouth.volume + c.by * 0.25) * 4) / 4;
        return this.setVolume(Math.max(0.25, next), tell(next > 1 ? "loudest" : next < 0.25 ? "softest" : c.by > 0 ? "louder" : "softer"), lang);
      }
      case "greet":
        return aside(c.thanks ? tell("welcome") : `${hello(lang, new Date())} ${tell("hello")}`);
      case "chat": {
        // "What page is this?" "Repeat that."
        const line = talkBack(c.chat, this.app, lang);
        this.told = { out: { line, tone: "ok" }, lang };
        return aside(line);
      }
      case "repeat":
        // The choices are read out again too, if they are still there.
        return this.told && this.answer({ line: this.told.out.line, tone: this.told.out.tone, choices: this.view.reply?.choices }, this.told.lang, true, true);
      case "language":
        learned = c.lang;
        this.ears?.speak(languages(this.view.choice === "auto" ? "auto" : c.lang, this.speak));
        return this.answer({ line: text(c.lang, "listening"), tone: "ok" }, c.lang, true);
    }
    if (this.view.sheet) {
      this.set({ sheet: null });
      if (["close", "cancel", "no"].includes(c.do)) return aside(tell("closed"));
    }

    this.set({ fresh: false });
    // "Opening Customers" was only the half of "open customer Parker".
    if (!started) this.mouth.hush();
    const { turn } = this;
    const job = ++this.jobs;
    const all = [c, ...(h.then ?? []).map((x) => x.command)];
    this.busy++;
    const work = async () => {
      if (job <= this.halted) return void this.busy--;
      // "I got 500 from Parker." "3 matches. Which one?" "The first": then comes the payment.
      if (c.do === "pick" && this.later && this.later.choices === this.choices) all.push(...this.later.steps);
      this.later = undefined;
      const slow = window.setTimeout(() => this.set({ working: true, reply: null }), 250);
      if (all.some((x) => x.do === "answer")) this.patient(lang);
      // "How many leads came in, and who owes me?": one answer.
      const told: string[] = [];
      try {
        if (h.undo && Date.now() - (this.undos.at(-1)?.at ?? 0) < REGRET) await this.undo();
        let from = location.href;
        for (let i = started ? 1 : 0; i < all.length; i++) {
          const command = all[i]!;
          // The next command needs the page this one opens.
          const last = all[i - 1];
          // "New customer, first name John": a window opens first.
          if (last?.do === "press" && command.do === "fill") {
            await until(() => (windowOnTop() || location.href !== from) && boxes().length > 0, 3000);
            await wait(80);
          }
          if (last?.do === "pick") {
            await until(() => location.href !== from || windowOnTop(), 3000);
            await wait(120);
          }
          // One match of a search opens by itself: that is another address.
          if (last && (last.do === "go" || (last.do === "list" && !(last.open && last.q)))) {
            const to = (last.do === "list" && last.filter && last.list.filters?.[last.filter]) || last.page.href;
            await until(() => arrived(to), 12_000);
            await wait(120);
          }
          from = location.href;
          const out = await this.step(command, lang, turn, instead && i === 0);
          if (job <= this.halted) break;
          if (command.do === "answer" && out.tone === "ok" && all[i + 1]?.do === "answer") {
            told.push(out.line);
            continue;
          }
          this.answer(
            told.length ? { ...out, line: [...told.splice(0), out.line].join(" ") } : out,
            lang,
            false,
            false,
            command.do === "fill" || command.do === "create" ? THINKS : undefined,
          );
          // Not done, or not all of it: do not go on (and never save half of it). A question is for them to answer first.
          const next = all[i + 1];
          if (out.tone !== "ok") break;
          if (out.choices && next && !["pick", "option", "fill"].includes(next.do)) {
            if (this.choices) this.later = { choices: this.choices, steps: all.slice(i + 1) };
            break;
          }
        }
      } catch (error) {
        console.error(error);
        if (job > this.halted) this.answer({ line: tell("failed"), tone: "miss" }, lang);
      }
      window.clearTimeout(slow);
      this.busy--;
      this.alive = Date.now();
      // The help chat may still be thinking.
      if (!this.view.reply && this.view.working && job > this.halted && all.at(-1)?.do === "ask") return;
      if (!this.busy) this.set({ working: false });
      this.settle();
    };
    this.queue = this.queue.then(work);
  }

  private async step(command: Heard["command"], lang: Lang, turn: number, instead = false): Promise<Outcome> {
    const { choices, save, agree, doIt, all, undo, asks: question } = this;
    const state = { choices, save, asks: question, agree, doIt, all, card: Boolean(this.view.reply?.card), undo, turn, instead };
    if (command.do === "scroll") return act(command, this.app, lang, state);
    // A question in the middle of a form does not change what "save it" means.
    const asks = command.do === "answer";
    this.choices = this.all = undefined;
    if (!asks) {
      this.save = this.asks = false;
      this.agree = this.doIt = undefined;
    }
    const out = await act(command, this.app, lang, state);
    const rows = out.card?.rows.slice(0, ROWS) ?? [];
    this.choices = out.choices ?? (rows.some((r) => r.href) ? rows : undefined);
    this.all = out.card?.all && { title: out.card.title, href: out.card.all.href };
    if (!asks) {
      this.save = out.save ?? false;
      this.asks = out.asks ?? false;
      this.agree = out.agree;
      this.doIt = out.doIt;
    }
    if (out.asked) this.asked = { ask: out.asked, at: Date.now() };
    if (out.undo) this.undos = [...this.undos.slice(-9), { turn, at: Date.now(), undo: out.undo }];
    // What is saved stays saved.
    if (["save", "agree"].includes(command.do) && out.tone === "ok") this.undos = [];
    if (out.line && out.tone !== "miss") this.before = `${command.do}: ${out.line}`.slice(0, 280);
    return out;
  }

  /** One of the choices or rows was tapped. */
  pick(n: number) {
    this.run({ command: { do: "pick", n }, lang: this.view.lang, quick: false, free: false, sure: true });
  }
  openAll() {
    this.run({ command: { do: "all" }, lang: this.view.lang, quick: false, free: false, sure: true });
  }
  /** Typed, or a tap on an idea. */
  async command(said: string) {
    const { lang } = this.view;
    this.set({ heard: said });
    this.turn++;
    if (!pageThere()) await untilThere();
    const h = this.know(said, lang);
    if (h && (h.sure || !this.app.think)) return this.run(h);
    void this.think([said], lang).then((done) => {
      if (done) return;
      if (h) this.run(h);
      else this.lost(said, lang);
    });
  }

  /* ---------------------------------------------------------------- understanding */

  private know = (said: string, lang: Lang) => understand(said, this.app.catalog, lang, this.screen);
  private get main(): Lang {
    return this.view.choice === "auto" ? (learned ?? this.speak) : this.view.choice;
  }

  /** The take that makes sense in its own language; else the surer one. */
  private judge(takes: Take[]): { at: number; h: Heard | null; score: number } {
    let best: { at: number; h: Heard | null; score: number } = { at: 0, h: null, score: -1 };
    takes.forEach((take, at) => {
      if (!take.texts.length) return;
      const all = take.texts.map((t) => this.know(t, take.lang));
      // The browser's other hearings only count when they are a clear command.
      let h = all.find((x) => x?.sure && !x.weak) ?? all.find((x) => x?.sure) ?? all[0] ?? null;
      // "Marry" or "Mary": the hearing that is a name.
      if (h && namesIn(h).length) {
        const own = h;
        const most = (x: Heard) => nameWords(namesIn(x));
        for (const x of [...all, ...(take.before ?? []).map((t) => this.know(t, take.lang))]) if (x?.sure && alikeBut(x, own) && namesIn(x).length === namesIn(own).length && most(x) > most(h)) h = x;
      }
      // "Click on medicine", and another hearing has the name that is on the screen: "Madison".
      if (h?.command.do === "press" && !onScreen(h)) h = [...all, ...(take.before ?? []).map((t) => this.know(t, take.lang))].find((x) => x && onScreen(x)) ?? h;
      const score = (h ? (h.weak ? 1.2 : h.sure ? 2 : 1.4) : 0) + (h?.lang === take.lang ? 1 : 0) + take.sure + (take.lang === this.main ? 0.3 : 0);
      if (score > best.score) best = { at, h, score };
    });
    return best;
  }
  private judged(takes: Take[], sentence?: object) {
    const { from, first } = (sentence && this.did.get(sentence)) ?? {};
    const of = JSON.stringify([takes, from]);
    if (this.judgedLast?.of !== of) {
      this.from = from;
      const best = this.judge(takes);
      this.from = undefined;
      // Nothing was added since it opened that page. The buttons there say nothing about these words.
      const same = first ? takes.findIndex((t) => t.lang === first.lang && bare(t.texts[0]) === bare(first.said)) : -1;
      if (first && same >= 0) Object.assign(best, { at: same, h: first.h });
      const said = takes[best.at]?.texts[0] ?? "";
      const c = best.h?.command;
      this.judgedLast = {
        of,
        is: {
          ...best,
          sounds:
            c?.do === "pick" || this.named(best.h)
              ? "whole"
              : c?.do === "answer" && !best.h?.then
                ? questionSounds(said, c.ask)
                : c?.do === "fill" && dayBegun(c.parts)
                  ? "half"
                  : sounds(said, best.h ? best.h.free : true),
        },
      };
    }
    return this.judgedLast.is;
  }
  /** "Click new lead": exactly a button here, so nothing more will follow. */
  private named(h: Heard | null) {
    return h?.command.do === "press" && h.command.verb && page.buttons().some((b) => b.join(" ") === (h.command as { words: string[] }).words.join(" "));
  }

  private onWords(take: Take, quiet: 0 | 1 | 2, sentence: object) {
    const said = take.texts[0]!;
    const did = this.did.get(sentence) ?? {};
    // Two people talking to each other do not keep it awake.
    if (!this.aside) this.alive = Date.now();
    this.never("fade");
    this.set({ heard: said, hearing: true, ...(this.view.reply?.card || this.view.reply?.choices?.length ? {} : { reply: null }) });
    this.after("words", 1200, () => this.set({ hearing: false }));
    const h = quiet ? this.know(said, take.lang) : null;
    // The numbers can be on their way before the sentence is over.
    if (h?.command.do === "answer" && h.sure) void this.app.figures?.(h.command.ask).catch(() => null);
    // While a page or a form is opening it is not known yet what is on it.
    if (this.busy || !pageThere() || (did.early && quiet === 1)) return;
    // Opening a page or scrolling is harmless: do it at the first short pause.
    // A guess waits for the whole sentence, and "no, I said…" too.
    if (!h || !h.sure || h.weak || h.undo || h.drop || isHush(said)) return;
    // Something is being filled in: "the email…" is a box, and no page.
    if (h.quick && ["go", "list"].includes(h.command.do) && (readScreen().busy || openChoices())) return;
    // Boxes can be filled again when more words come.
    const typing = h.command.do === "fill" || (h.command.do === "create" && h.command.lead.length + h.command.parts.length > 0);
    if (quiet === 2) {
      if (!typing || keyOf(h) === did.early) return;
      this.did.set(sentence, { ...did, early: keyOf(h) });
      this.run({ ...h, then: undefined });
    } else if (h.quick) {
      this.did.set(sentence, { ...did, early: keyOf(h), from: location.pathname, first: { said, lang: take.lang, h } });
      this.run(h);
    } else if (h.command.do === "create" && h.free && did.form !== h.command.what.id) {
      // The form can open while the rest is still being said.
      this.did.set(sentence, { ...did, form: h.command.what.id });
      this.run({ ...h, then: undefined, command: { ...h.command, lead: [], parts: h.command.parts.filter((p) => p.kind === "customer" && isPronoun(p.value.map((w) => w.n))) } });
    }
  }

  private onSentence(takes: Take[], sentence: object) {
    this.never("words");
    this.set({ hearing: false });
    const { early, form } = this.did.get(sentence) ?? {};
    const { h } = this.judged(takes, sentence);
    // "Stop" is for what is at work now, so it does not wait for that.
    if (h?.command.do === "halt" && this.halt(h.lang)) return;
    // Said while the last command is still at work or its page on its way, like "first name John" before the form is there.
    if ((this.busy || !pageThere()) && !early && !form) {
      const { halts } = this;
      this.queue = this.queue.then(untilThere).then(() => {
        this.judgedLast = null;
        if (halts === this.halts) this.sentence(takes);
      });
    } else this.sentence(takes, sentence);
  }

  /** `sentence`: not given when it had to wait for the command before it. */
  private sentence(takes: Take[], sentence?: object) {
    const { early, form: formed } = (sentence && this.did.get(sentence)) ?? {};
    const { at, h: alone } = this.judged(takes, sentence);
    const said = takes[at]!.texts[0]!;
    // "Okay", "um", "well": they are thinking.
    if (isHush(said) && !this.rest) return this.forget();
    // "Let me check": its own words, however they came in.
    if (isWaiting(said) && Date.now() - this.waitedAt < GIVES_UP) return this.forget();
    // The end of the CRM's own voice, from a loudspeaker that is late.
    if (takes[at]!.mine && (!alone?.sure || alone.weak)) return this.forget();
    // "Okay" and names sound the same in both languages: then the language stays as it was.
    const spoken = languageOf(words(said), alone ? takes[at]!.lang : this.main);
    // "Open the…" and then "customers": together they are one command.
    const half = this.rest && Date.now() - this.rest.at < HALF_WAITS ? this.rest.text : "";
    const joined = half && (!alone?.sure || alone.weak || (sounds(half) === "half" && alone.command.do !== "fill")) ? this.know(`${half} ${said}`, spoken) : null;
    const h = joined?.sure && !joined.weak ? joined : alone;
    this.rest = undefined;
    this.set({ heard: h === joined ? `${half} ${said}` : said });
    const heard = () => {
      this.alive = Date.now();
      this.misses = this.strange = 0;
      this.aside = false;
      if (said.includes(" ") && h && !h.weak) learned = h.lang;
    };
    if (h?.drop) {
      heard();
      // "Open customers… never mind": it may have opened already.
      this.queue = this.queue.then(async () => {
        if (early || formed) await this.undo();
        this.answer({ line: text(h.lang, "fine"), tone: "ok" }, h.lang);
      });
      this.turn++;
      return;
    }
    // "Yes, delete it" has to come from a person, and the CRM's own question ends with those words.
    if (h?.command.do === "agree" && takes[at]!.mine && (this.agree || this.app.deletes)) {
      heard();
      return this.answer({ line: text(h.lang, "onceMore"), tone: "care" }, h.lang, true);
    }
    if (h && (h.sure || !this.app.think)) {
      heard();
      const started = keyOf(h) === early;
      // "Scroll down… a little bit": that much, from where it was.
      const instead = h.command.do === "scroll" && (early?.startsWith('{"do":"scroll"') ?? false);
      if (!started || h.then?.length) this.run(h, started, instead);
      this.turn++;
      return;
    }
    if (early && !h) return;
    this.turn++;
    const all = half ? `${half} ${said}` : said;
    if (this.elsewhere(all, spoken)) return;
    // Half a sentence waits for the rest first, also with the AI.
    if (this.app.think && (h || sounds(all) !== "half")) {
      const { turn } = this;
      void this.think([all, ...takes.flatMap((t) => t.texts)], spoken).then((done) => {
        if (done || turn !== this.turn) return;
        if (h) this.run(h);
        else this.lost(all, spoken);
      });
      return;
    }
    this.lost(all, spoken);
    // Phones hear one language at a time. Words of the other one came through, or a second miss: change over.
    const { ears } = this;
    if (ears && this.view.choice === "auto" && !ears.both && (!learned || languageOf(words(said), spoken) !== spoken || ++this.misses > 1)) {
      this.misses = 0;
      learned = spoken === "en" ? "es" : "en";
      ears.speak(languages("auto", this.speak));
      this.answer({ line: text(learned, "again"), tone: "miss" }, learned);
    }
  }
  /** Those words were for nobody: they go away again. */
  private forget() {
    this.after("forget", 1200, () => !this.view.hearing && !this.view.reply && this.set({ heard: "" }));
  }

  /** They talk to somebody in the room. Said once; then it keeps still until it hears a command. */
  private elsewhere(said: string, lang: Lang): boolean {
    const many = said.split(" ").length;
    if (!this.aside) {
      if (sounds(said) === "half") return false;
      this.strange++;
      if (!(this.strange > 1 && many >= 4) && many <= 14) return false;
      this.aside = true;
      this.answer({ line: text(lang, "aside"), tone: "ok" }, lang);
    } else this.forget();
    return true;
  }

  /** Nobody understood it: wait for the other half, or offer what comes close. */
  private lost(said: string, lang: Lang) {
    const more = sounds(said) === "half";
    this.rest = { text: said, at: Date.now() };
    const close = more ? null : (barred(said, this.app, lang) ?? suggest(said, this.app, lang));
    if (close) this.choices = close.choices;
    const { reply } = this.view;
    // They are still speaking: only show it.
    if (more) return this.set({ lang, fresh: false, read: 1, reply: { line: text(lang, "goOn"), tone: "ok", choices: this.choices ? reply?.choices : undefined } });
    this.answer(close ?? { line: text(lang, readScreen().busy ? "sayBox" : "lost", { name: said }), tone: "miss", choices: reply?.choices, card: reply?.card }, lang);
  }

  /** The rules are not sure and there is an AI key: ask it. False when it has no answer. */
  private async think(said: string[], lang: Lang): Promise<boolean> {
    const ask = this.app.think;
    if (!ask || !said[0]?.includes(" ")) return false;
    const { turn } = this;
    this.set({ working: true, reply: null, fresh: false, lang });
    this.patient(lang);
    const plan = await ask(question(this.app.catalog, said, lang, boxes(), buttons(), this.before)).catch(() => null);
    // They already said something else.
    if (turn !== this.turn) return true;
    this.never("soon", "still");
    this.set({ working: this.busy > 0 });
    const h = plan && fromPlan(plan, this.app.catalog);
    if (h) {
      this.run(h);
      return true;
    }
    if (!plan?.reply) return false;
    this.alive = Date.now();
    this.answer({ line: plan.reply, tone: "care" }, plan.lang === "es" ? "es" : "en");
    return true;
  }
}
