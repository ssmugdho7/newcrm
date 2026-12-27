"use client";

import { Languages, Mic, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { act, barred, suggest, type App, type Found, type Outcome } from "./act";
import { fromPlan, question } from "./brain";
import { canHear, Ears, type Take, type Trouble } from "./ears";
import { arrived, boxes, buttons, labels, lastSpot, openChoices, reach, readMenu, readScreen, until, wait, windowOnTop } from "./hands";
import { isPronoun } from "./everyday";
import { isHush, understand } from "./mend";
import { canSpeak, firstPart, Mouth } from "./mouth";
import { nameWords } from "./names";
import { EXAMPLES, text, type TextKey } from "./text";
import { languageOf, sounds, type Heard, type Screen } from "./understand";
import styles from "./voice.module.css";
import { words, type Lang } from "./words";

const SAVED = "voice:language";
type Choice = Lang | "auto";
const savedChoice = (): Choice => {
  try {
    const v = localStorage.getItem(SAVED);
    return v === "en" || v === "es" ? v : "auto";
  } catch {
    return "auto";
  }
};
/** The microphone closes by itself after this long without a command. With a form open people look things up in between. */
const FORGOTTEN = 60_000;
const FORGOTTEN_FORM = 180_000;
/** The language people turned out to speak, kept while they move between screens. */
let learned: Lang | null = null;
const languages = (choice: Choice, speak: Lang): Lang[] => (choice !== "auto" ? [choice] : (learned ?? speak) === "es" ? ["es", "en"] : ["en", "es"]);
const screen: Screen = {
  labels,
  buttons: () => buttons(reach()).map((b) => words(b.text)),
  submits: () =>
    buttons(reach())
      .filter((b) => b.el instanceof HTMLButtonElement && b.el.type === "submit" && b.el.form)
      .map((b) => words(b.text)),
  last: () => (lastSpot().length ? lastSpot() : null),
  form: readScreen,
  menu: readMenu,
  here: () => location.pathname,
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
/** How long the first half of a sentence waits for the other half, and an action can be taken back by "no, I said…". */
const HALF_WAITS = 9000;
const REGRET = 25_000;

type Memory = {
  choices?: Found[];
  save?: boolean;
  /** What "yes, delete it" does now. */
  agree?: Outcome["agree"];
  /** Commands at work. A form may be on its way. */
  busy: number;
  early?: string;
  /** The form opened for the sentence being said. */
  form?: string;
  alive: number;
  queue: Promise<unknown>;
  /** What can be put back, newest last. `turn`: the sentence it belongs to. */
  done: Array<{ turn: number; at: number; undo: () => Promise<boolean> }>;
  turn: number;
  /** Words that were not a whole command yet: "open the…" */
  rest?: { text: string; at: number };
  /** For the AI: the command before this one. */
  before: string;
  /** Counts the answers: one that comes late is not said over a newer one. */
  answers: number;
  /** When somebody spoke up while the CRM was speaking. */
  cutIn: number;
};

/**
 * The microphone button and the bar that shows what was heard and done. Loaded on the first press.
 * `speak` is the language of the screens; people may talk in either one.
 */
export function VoiceBar({ app, speak, onClose }: { app: App; speak: Lang; onClose: () => void }) {
  const [choice, setChoice] = useState<Choice>(savedChoice);
  const [lang, setLang] = useState<Lang>(() => (choice === "auto" ? (learned ?? speak) : choice));
  const [heard, setHeard] = useState("");
  const [state, setState] = useState<"starting" | "listening" | "working" | "off">("starting");
  const [result, setResult] = useState<Outcome | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [examples, setExamples] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const ears = useRef<Ears | null>(null);
  const mouth = useRef<Mouth | null>(null);
  const bar = useRef<HTMLElement>(null);
  const level = useRef<HTMLSpanElement>(null);
  const latest = useRef({ app, choice, onClose });
  const memory = useRef<Memory>({ alive: 0, busy: 0, queue: Promise.resolve(), done: [], turn: 0, before: "", answers: 0, cutIn: 0 });
  useEffect(() => {
    latest.current = { app, choice, onClose };
  });

  /** Show what happened, and say it. */
  const answer = useCallback((out: Outcome, spoken: Lang) => {
    const mine = ++memory.current.answers;
    setResult(out);
    if (out.later)
      return void out.later.then((full) => {
        if (mine !== memory.current.answers) return;
        const { text: part, all } = firstPart(full);
        mouth.current?.say(part ? `${part} ${all ? "" : text(spoken, "rest")}` : out.line, spoken);
      });
    const few = out.choices && out.choices.length <= 4 ? out.choices.map((c, i) => ` ${i + 1}, ${c.title}.`).join("") : "";
    mouth.current?.say(out.line + few, spoken);
  }, []);
  const sound = useCallback((on: boolean) => {
    mouth.current?.mute(!on);
    setQuiet(!on);
  }, []);

  /** Put back everything the last sentence did. */
  const undo = useCallback(async () => {
    const m = memory.current;
    const turn = m.done.at(-1)?.turn;
    let any = false;
    while (m.done.length && m.done.at(-1)!.turn === turn) any = (await m.done.pop()!.undo()) || any;
    return any;
  }, []);

  /** `started`: the first command already ran while the sentence was still being said. */
  const run = useCallback(
    (h: Heard, started = false) => {
      const m = memory.current;
      m.alive = Date.now();
      setLang(h.lang);
      // "Stop" to a voice that is speaking means only that.
      if (h.command.do === "stop") return Date.now() - m.cutIn < 3000 ? undefined : latest.current.onClose();
      if (h.command.do === "help") {
        setExamples(true);
        return answer({ line: text(h.lang, "hereExamples"), tone: "ok" }, h.lang);
      }
      if (h.command.do === "sound") {
        sound(h.command.on);
        return answer({ line: text(h.lang, h.command.on ? "spoken" : "silent"), tone: "ok" }, h.lang);
      }
      if (h.command.do === "greet") return answer({ line: text(h.lang, h.command.thanks ? "welcome" : "hello"), tone: "ok" }, h.lang);
      if (h.command.do === "repeat") return void mouth.current?.again();
      if (h.command.do === "language") {
        learned = h.command.lang;
        ears.current?.speak(languages(latest.current.choice === "auto" ? "auto" : h.command.lang, speak));
        setLang(h.command.lang);
        return answer({ line: text(h.command.lang, "listening"), tone: "ok" }, h.command.lang);
      }
      setExamples(false);
      const turn = m.turn;
      const step = async (command: Heard["command"]) => {
        const before = { choices: m.choices, save: m.save, agree: m.agree, undo, turn };
        m.choices = undefined;
        m.save = false;
        m.agree = undefined;
        const out = await act(command, latest.current.app, h.lang, before);
        m.choices = out.choices;
        m.save = out.save;
        m.agree = out.agree;
        if (out.undo) m.done = [...m.done.slice(-9), { turn, at: Date.now(), undo: out.undo }];
        // What is saved stays saved.
        if (["save", "agree"].includes(command.do) && out.tone === "ok") m.done = [];
        if (out.line && out.tone !== "miss") m.before = `${command.do}: ${out.line}`;
        answer(out, h.lang);
        return out;
      };
      m.busy++;
      const job = async () => {
        const slow = window.setTimeout(() => setState("working"), 250);
        try {
          if (h.undo && Date.now() - (m.done.at(-1)?.at ?? 0) < REGRET) await undo();
          const all = [h.command, ...(h.then ?? []).map((x) => x.command)];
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
            if (last && (last.do === "go" || last.do === "list")) {
              await until(() => arrived(last.page.href), 12_000);
              await wait(120);
            }
            from = location.href;
            // Not done, or not all of it: do not go on (and never save half of it).
            if ((await step(command)).tone !== "ok") break;
          }
        } catch (error) {
          console.error(error);
          answer({ line: text(h.lang, "failed"), tone: "miss" }, h.lang);
        }
        window.clearTimeout(slow);
        m.busy--;
        m.alive = Date.now();
        setState((s) => (s === "working" ? "listening" : s));
      };
      m.queue = m.queue.then(job);
    },
    [speak, undo, answer, sound],
  );

  /** Nobody understood it: wait for the other half, or offer what comes close. */
  const lost = useCallback(
    (said: string, spoken: Lang) => {
      const m = memory.current;
      const more = sounds(said) === "half";
      m.rest = { text: said, at: Date.now() };
      const close = more ? null : (barred(said, latest.current.app, spoken) ?? suggest(said, latest.current.app, spoken));
      if (close) m.choices = close.choices;
      // They are still speaking: only show it.
      if (more) return setResult((r) => ({ line: text(spoken, "goOn"), tone: "ok", choices: m.choices ? r?.choices : undefined }));
      answer(close ?? { line: text(spoken, readScreen().busy ? "sayBox" : "lost", { name: said }), tone: "miss", choices: m.choices }, spoken);
    },
    [answer],
  );

  /** The rules are not sure and there is an AI key: ask it. False when it has no answer. */
  const think = useCallback(
    async (said: string[], spoken: Lang): Promise<boolean> => {
      const m = memory.current;
      const ask = latest.current.app.think;
      if (!ask || !said[0]?.includes(" ")) return false;
      const turn = m.turn;
      setState("working");
      setResult({ line: text(spoken, "thinking"), tone: "ok" });
      const plan = await ask(question(latest.current.app.catalog, said, spoken, boxes(), buttons(), m.before)).catch(() => null);
      // They already said something else.
      if (turn !== m.turn) return true;
      setState((s) => (s === "working" ? "listening" : s));
      const h = plan && fromPlan(plan, latest.current.app.catalog);
      if (h) {
        run(h);
        return true;
      }
      if (!plan?.reply) return false;
      m.alive = Date.now();
      answer({ line: plan.reply, tone: "care" }, plan.lang === "es" ? "es" : "en");
      return true;
    },
    [run, answer],
  );

  useEffect(() => {
    const m = memory.current;
    m.alive = Date.now();
    const first = savedChoice();
    const key = (h: Heard) => JSON.stringify(h.command, (k, v) => (k === "page" || k === "list" || k === "what" ? (v?.id ?? v?.page) : v));
    const offered = () => (memory.current.choices ?? []).map((c) => words(c.title));
    const know = (t: string, l: Lang) => understand(t, latest.current.app.catalog, l, { ...screen, offered });
    /** Without the box somebody clicked in, which takes any words. */
    const knowStrictly = (t: string, l: Lang) => understand(t, latest.current.app.catalog, l, { ...screen, offered, form: () => ({ ...readScreen(), chosen: null }) });

    const main = () => (latest.current.choice === "auto" ? (learned ?? speak) : latest.current.choice);
    /** The take that makes sense in its own language; else the surer one. */
    const judge = (takes: Take[]) => {
      let best: { at: number; h: Heard | null; score: number } = { at: 0, h: null, score: -1 };
      takes.forEach((take, at) => {
        if (!take.texts.length) return;
        const all = take.texts.map((t) => know(t, take.lang));
        // The browser's other hearings only count when they are a clear command.
        let h = all.find((x) => x?.sure && !x.weak) ?? all.find((x) => x?.sure) ?? all[0] ?? null;
        // "Marry" or "Mary": the hearing that is a name.
        if (h && namesIn(h).length) {
          const own = h;
          const most = (x: Heard) => nameWords(namesIn(x));
          for (const x of [...all, ...(take.before ?? []).map((t) => know(t, take.lang))]) if (x?.sure && alikeBut(x, own) && namesIn(x).length === namesIn(own).length && most(x) > most(h)) h = x;
        }
        const score = (h ? (h.weak ? 1.2 : h.sure ? 2 : 1.4) : 0) + (h?.lang === take.lang ? 1 : 0) + take.sure + (take.lang === main() ? 0.3 : 0);
        if (score > best.score) best = { at, h, score };
      });
      return best;
    };
    let last: { of: string; is: ReturnType<typeof judge> & { sounds: ReturnType<typeof sounds> } } | null = null;
    const judged = (takes: Take[]) => {
      const of = JSON.stringify(takes);
      if (last?.of !== of) {
        const best = judge(takes);
        last = { of, is: { ...best, sounds: named(best.h) ? "whole" : sounds(takes[best.at]?.texts[0] ?? "", best.h ? best.h.free : true) } };
      }
      return last.is;
    };
    /** "Click new lead": exactly a button here, so nothing more will follow. */
    const named = (h: Heard | null) => h?.command.do === "press" && h.command.verb && screen.buttons().some((b) => b.join(" ") === (h.command as { words: string[] }).words.join(" "));
    let misses = 0;
    const sentence = (takes: Take[], early?: string, formed?: string) => {
      const { at, h: alone } = judged(takes);
      const said = takes[at]!.texts[0]!;
      // "Okay", "um", "well": they are thinking.
      if (isHush(said) && !m.rest) return;
      // A piece of the CRM's own voice, misheard.
      if (takes[at]!.echo && (!alone || alone.weak) && !said.includes(" ")) return;
      // "Okay" and names sound the same in both languages: then the language stays as it was.
      const spoken = languageOf(words(said), alone ? takes[at]!.lang : main());
      // "Open the…" and then "customers": together they are one command.
      const half = m.rest && Date.now() - m.rest.at < HALF_WAITS ? m.rest.text : "";
      const joined = half && (!alone?.sure || alone.weak || (sounds(half) === "half" && alone.command.do !== "fill")) ? know(`${half} ${said}`, spoken) : null;
      const h = joined?.sure && !joined.weak ? joined : alone;
      m.rest = undefined;
      setHeard(h === joined ? `${half} ${said}` : said);
      const heard = () => {
        m.alive = Date.now();
        misses = 0;
        if (said.includes(" ") && h && !h.weak) learned = h.lang;
      };
      if (h?.drop) {
        heard();
        // "Open customers… never mind": it may have opened already.
        m.queue = m.queue.then(async () => {
          if (early || formed) await undo();
          answer({ line: text(h.lang, "fine"), tone: "ok" }, h.lang);
        });
        m.turn++;
        return;
      }
      if (h && (h.sure || !latest.current.app.think)) {
        heard();
        const started = key(h) === early;
        if (!started || h.then?.length) run(h, started);
        m.turn++;
        return;
      }
      if (early && !h) return;
      m.turn++;
      const all = half ? `${half} ${said}` : said;
      // Half a sentence waits for the rest first, also with the AI.
      if (latest.current.app.think && (h || sounds(all) !== "half")) {
        const turn = m.turn;
        void think([all, ...takes.flatMap((t) => t.texts)], spoken).then((done) => {
          if (done || turn !== m.turn) return;
          if (h) run(h);
          else lost(all, spoken);
        });
        return;
      }
      lost(all, spoken);
      // Phones hear one language at a time. Words of the other one came through, or a second miss: change over.
      if (latest.current.choice === "auto" && !hearing.both && (!learned || languageOf(words(said), spoken) !== spoken || ++misses > 1)) {
        misses = 0;
        learned = spoken === "en" ? "es" : "en";
        hearing.speak(languages("auto", speak));
        answer({ line: text(learned, "again"), tone: "miss" }, learned);
      }
    };
    const hearing = new Ears(languages(first, speak), {
      judge: judged,
      onWords(take, quiet) {
        m.alive = Date.now();
        setHeard(take.texts[0]!);
        // While a form is opening its boxes are not known yet.
        if (!quiet || m.busy || (m.early && quiet === 1)) return;
        // Opening a page or scrolling is harmless: do it at the first short pause.
        const h = know(take.texts[0]!, take.lang);
        // A guess waits for the whole sentence, and "no, I said…" too.
        if (!h || !h.sure || h.weak || h.undo || h.drop || isHush(take.texts[0]!)) return;
        // Something is being filled in: "the email…" is a box, and no page.
        if (h.quick && ["go", "list"].includes(h.command.do) && (readScreen().busy || openChoices())) return;
        // Boxes can be filled again when more words come.
        const typing = h.command.do === "fill" || (h.command.do === "create" && h.command.lead.length + h.command.parts.length > 0);
        if (quiet === 2) {
          if (!typing || key(h) === m.early) return;
          m.early = key(h);
          run({ ...h, then: undefined });
        } else if (h.quick) {
          m.early = key(h);
          run(h);
        } else if (h.command.do === "create" && h.free && m.form !== h.command.what.id) {
          // The form can open while the rest is still being said.
          m.form = h.command.what.id;
          run({ ...h, then: undefined, command: { ...h.command, lead: [], parts: h.command.parts.filter((p) => p.kind === "customer" && isPronoun(p.value.map((w) => w.n))) } });
        }
      },
      onSentence(takes) {
        const early = m.early;
        const formed = m.form;
        m.early = undefined;
        m.form = undefined;
        // Said while the last command is still at work, like "first name John" before the form is there.
        if (m.busy && !early && !formed) {
          m.queue = m.queue.then(() => {
            last = null;
            sentence(takes);
          });
        } else sentence(takes, early, formed);
      },
      onLevel(v) {
        level.current?.style.setProperty("--level", v.toFixed(2));
      },
      real(t, l, strict) {
        const h = strict ? knowStrictly(t, l) : know(t, l);
        return Boolean(h?.sure && !h.weak);
      },
      onSpeakUp() {
        m.cutIn = Date.now();
        mouth.current?.hush();
      },
      onTrouble(why) {
        setTrouble(why);
        setResult(null);
        setState("off");
      },
    });
    ears.current = hearing;
    const voice = new Mouth(
      () => hearing.calm,
      (saying) => {
        hearing.saying(saying);
        setSpeaking(saying !== null);
        m.alive = Date.now();
      },
    );
    mouth.current = voice;
    setQuiet(voice.quiet);
    if (canHear()) void hearing.start().then(() => setState((s) => (s === "starting" ? "listening" : s)));
    else {
      setTrouble("unsupported");
      setState("off");
    }
    const sleep = window.setInterval(() => Date.now() - m.alive > (readScreen().busy ? FORGOTTEN_FORM : FORGOTTEN) && canHear() && latest.current.onClose(), 2000);
    const hidden = () => document.hidden && latest.current.onClose();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      voice.hush();
      hearing.stop();
      window.clearInterval(sleep);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [run, speak, undo, think, lost, answer]);

  // Pressing the bar is not "outside" an open window, which would close it. And a window must not cover the bar.
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const keep = (e: Event) => e.stopPropagation();
    el.addEventListener("pointerdown", keep);
    el.addEventListener("focusin", keep);
    const lift = () => {
      const windows = document.querySelectorAll("dialog[open]").length;
      if (el.dataset.over === String(windows)) return;
      el.dataset.over = String(windows);
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover?.();
    };
    lift();
    const timer = window.setInterval(lift, 400);
    return () => {
      el.removeEventListener("pointerdown", keep);
      el.removeEventListener("focusin", keep);
      window.clearInterval(timer);
    };
  }, []);

  const pick = (next: Choice) => {
    setChoice(next);
    try {
      if (next === "auto") localStorage.removeItem(SAVED);
      else localStorage.setItem(SAVED, next);
    } catch {
      /* only for this visit then */
    }
    learned = null;
    const l = next === "auto" ? speak : next;
    setLang(l);
    ears.current?.speak(languages(next, speak));
  };
  const command = (t: string) => {
    setHeard(t);
    const h = understand(t, app.catalog, lang, screen);
    memory.current.turn++;
    if (h && (h.sure || !app.think)) return run(h);
    void think([t], lang).then((done) => {
      if (done) return;
      if (h) run(h);
      else lost(t, lang);
    });
  };

  const tell = (key: TextKey) => text(lang, key);
  const line = state === "working" ? tell(state) : result?.line || tell(trouble ?? (state === "starting" ? "starting" : "listening"));
  return (
    <section ref={bar} popover="manual" data-voice="" className={`${styles.bar} no-print`} aria-label={tell("bar")} lang={lang}>
      {examples ? (
        <div className={styles.examples}>
          <ul>
            {EXAMPLES[lang].map((e) => (
              <li key={e}>“{e}”</li>
            ))}
          </ul>
          <p>{tell(app.think ? "privacyAi" : "privacy")}</p>
        </div>
      ) : null}
      {result?.choices?.length ? (
        <ol className={styles.choices}>
          {result.choices.map((c, i) => (
            <li key={`${c.title}${i}`}>
              <button type="button" onClick={() => run({ command: { do: "pick", n: i + 1 }, lang, quick: false, free: false, sure: true })}>
                <b>{i + 1}</b>
                <span>
                  {c.title}
                  {c.detail ? <small>{c.detail}</small> : null}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <div className={styles.row}>
        <span ref={level} className={styles.dot} data-state={speaking ? "speaking" : trouble ? "off" : state} aria-hidden="true">
          {speaking ? <Volume2 size={18} /> : <Mic size={18} />}
        </span>
        <div className={styles.words}>
          <p className={styles.heard}>{heard || (trouble ? "" : `“${EXAMPLES[lang][1]}”`)}</p>
          <p className={styles.line} role="status" data-tone={result?.tone ?? (trouble ? "miss" : undefined)}>
            {line}
          </p>
        </div>
        <button
          type="button"
          className={styles.small}
          onClick={() => pick(choice === "auto" ? "en" : choice === "en" ? "es" : "auto")}
          title={choice === "auto" ? tell("auto") : tell("language")}
          aria-label={`${tell("language")}: ${choice === "auto" ? tell("auto") : choice === "en" ? "English" : "Español"}`}
        >
          {choice === "auto" ? <Languages size={16} aria-hidden="true" /> : choice.toUpperCase()}
        </button>
        {canSpeak() ? (
          <button type="button" className={styles.small} onClick={() => sound(quiet)} aria-label={tell(quiet ? "soundOff" : "soundOn")} title={tell(quiet ? "soundOff" : "soundOn")}>
            {quiet ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.small}
          onClick={() => setExamples((v) => !v)}
          aria-expanded={examples}
          aria-label={tell(examples ? "hideExamples" : "examples")}
          title={tell(examples ? "hideExamples" : "examples")}
        >
          ?
        </button>
        <button type="button" className={styles.small} onClick={onClose} aria-label={tell("stopMic")} title={tell("stopMic")}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      {trouble ? (
        <form
          className={styles.type}
          onSubmit={(e) => {
            e.preventDefault();
            const box = e.currentTarget.elements.namedItem("command") as HTMLInputElement;
            if (box.value.trim()) command(box.value.trim());
            box.value = "";
          }}
        >
          <input name="command" aria-label={tell("type")} placeholder={tell("type")} autoComplete="off" maxLength={200} />
          <button type="submit">{tell("typed")}</button>
        </form>
      ) : null}
    </section>
  );
}
