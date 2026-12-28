"use client";

import { Keyboard, Maximize2, Mic, Minimize2, Pause, SlidersHorizontal, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { App } from "./act";
import { Conversation } from "./conversation";
import { onTouch, openChoices, windowOnTop } from "./hands";
import { useHost, useOver } from "./host";
import type { Light, Phase } from "./light";
import { canSpeak } from "./mouth";
import { Settings } from "./settings";
import { Answer, Ball, Chips, Choices, Numbers, Sheet, Stage, TypeBox } from "./stage";
import styles from "./stage.module.css";
import { EXAMPLES, ideas, text, type TextKey } from "./text";
import type { Lang } from "./words";

/**
 * The voice on the screen: the ball, the glow, what was heard and answered. Loaded on the first press of the microphone.
 * `speak` is the language of the screens; people may talk in either one. `from`: the button that was pressed.
 */
export function VoiceBar({ app, speak, from, colours, onClose }: { app: App; speak: Lang; from?: DOMRect | null; colours: string; onClose: () => void }) {
  const root = useRef<HTMLElement>(null);
  const light = useRef<Light>(null);
  const [talk] = useState(() => new Conversation(app, speak));
  const view = useSyncExternalStore(talk.subscribe, talk.get, talk.get);
  const host = useHost(root, colours);
  const over = useOver();
  /** The box to type in, and what already stands in it. */
  const [typing, setTyping] = useState<string | null>(null);

  // It fades away, and is silent at once.
  const leaving = useRef(false);
  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    talk.end();
    const el = root.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el?.animate || calm || document.hidden) return onClose();
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, easing: "ease-out", fill: "forwards" }).finished.then(onClose, onClose);
  }, [talk, onClose]);
  useEffect(() => {
    talk.app = app;
    talk.events = { close, level: (loud) => light.current?.level(loud), beat: (loud) => light.current?.beat(loud) };
  });
  useEffect(() => {
    leaving.current = false;
    talk.start();
    onTouch((el) => light.current?.visit(el));
    return () => {
      talk.end();
      onTouch(() => {});
    };
  }, [talk]);
  // Escape ends what it is saying, then closes the card, and then the voice. An open window or list has it first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !e.isTrusted || e.defaultPrevented || windowOnTop() || openChoices()) return;
      const { sheet, reply, speaking, hearing } = talk.get();
      if (speaking && !hearing) talk.press();
      else if (sheet || reply?.card || reply?.choices?.length) talk.dismiss();
      else if (root.current?.contains(document.activeElement) || document.activeElement === document.body) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [talk, close]);

  const { lang, power, trouble, reply, heard, sheet, quiet } = view;
  const tell = (key: TextKey) => text(lang, key);
  const resting = power === "paused" || power === "asleep";
  // "Let me check" is said while it is still thinking.
  const phase: Phase =
    view.working && !reply
      ? "thinking"
      : view.hearing
        ? "hearing"
        : view.speaking
          ? "speaking"
          : view.working
            ? "thinking"
            : power === "on"
              ? "listening"
              : resting
                ? "paused"
                : power;
  const small = over || view.small || power === "asleep";
  const choices = reply?.choices?.length ? reply.choices : null;
  const card = sheet || choices || reply?.card;

  const hint: Record<Phase, TextKey | null> = {
    starting: "starting",
    listening: "listening",
    hearing: "hearing",
    thinking: "working",
    speaking: "speaking",
    paused: power === "asleep" ? "asleep" : "paused",
    off: null,
  };
  const press: Record<Phase, TextKey> = { starting: "starting", listening: "pause", hearing: "pause", thinking: "halt", speaking: "skip", paused: "resume", off: "retry" };
  const line = hint[phase];
  // Without a microphone a command can still be typed, and is answered.
  const said =
    trouble && !reply && !view.working ? (
      <Answer line={tell(trouble)} read={1} />
    ) : view.hearing && heard ? (
      <div className={styles.said} aria-hidden="true">
        {heard}
      </div>
    ) : (
      <>
        {heard && !small && (reply || view.working) ? (
          <div className={styles.heard} aria-hidden="true">
            “{heard}”
          </div>
        ) : null}
        {reply?.line ? (
          <Answer line={reply.line} read={view.read} />
        ) : view.working ? (
          <div className={styles.answer}>
            <span data-read="">{tell("thinking").replace("…", "")}</span>
            <span data-read="" className={styles.wait} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : heard || view.fresh ? (
          <div className={styles.said}>{heard || tell("hello")}</div>
        ) : null}
      </>
    );
  // No <p> here: the windows of the CRM have rules of their own for those.
  const words = (
    <div className={styles.talk} role="status">
      {line ? <div className={styles.hint}>{tell(line)}</div> : null}
      {said}
    </div>
  );

  const behind =
    sheet === "settings" ? (
      <Settings talk={talk} view={view} />
    ) : sheet === "examples" ? (
      <Sheet title={tell("examples")} close={tell("closeCard")} onClose={() => talk.show(null)} wide>
        <ul className={styles.examples}>
          {EXAMPLES[lang].map((example) => (
            <li key={example}>
              <button
                type="button"
                onClick={() => {
                  talk.show(null);
                  setTyping(example);
                }}
              >
                “{example}”
              </button>
            </li>
          ))}
        </ul>
        <div className={styles.note}>{tell(app.think ? "privacyAi" : "privacy")}</div>
      </Sheet>
    ) : choices ? (
      <Choices items={choices} onPick={(n) => talk.pick(n)} />
    ) : reply?.card ? (
      <Numbers card={reply.card} close={tell("closeCard")} onClose={() => talk.dismiss()} onPick={(n) => talk.pick(n)} onAll={() => talk.openAll()} />
    ) : null;

  const type =
    typing !== null || trouble ? (
      <TypeBox key={typing ?? ""} label={tell("type")} go={tell("typed")} first={typing || undefined} focus={typing !== null} onSend={(command) => talk.command(command)} />
    ) : null;
  const button = (label: string, icon: React.ReactNode, onPress: () => void, open?: boolean) => (
    <button type="button" className={styles.round} onClick={onPress} aria-label={label} title={label} aria-expanded={open}>
      {icon}
    </button>
  );
  const silent = quiet && canSpeak();
  const controls = (
    <div className={styles.controls}>
      {silent
        ? button(tell("soundOff"), <VolumeX size={17} aria-hidden="true" />, () => talk.sound(true))
        : button(tell("settings"), canSpeak() ? `${view.speed}×` : <SlidersHorizontal size={16} aria-hidden="true" />, () => talk.show(sheet === "settings" ? null : "settings"), sheet === "settings")}
      {button(tell("keys"), <Keyboard size={17} aria-hidden="true" />, () => setTyping((old) => (old === null ? "" : null)), typing !== null)}
      {power === "on" || power === "starting"
        ? button(tell("pause"), <Pause size={16} aria-hidden="true" />, () => talk.sleep("paused"))
        : button(tell(trouble ? "retry" : "resume"), <Mic size={16} aria-hidden="true" />, () => void talk.wake())}
      {over || power === "asleep"
        ? null
        : button(tell(small ? "unfold" : "fold"), small ? <Maximize2 size={15} aria-hidden="true" /> : <Minimize2 size={15} aria-hidden="true" />, () => talk.setSmall(!small))}
      {button(tell("stopMic"), <X size={17} aria-hidden="true" />, close)}
    </div>
  );
  const ball = <Ball label={tell(press[phase])} onPress={() => talk.press()} />;

  return createPortal(
    <Stage
      rootRef={root}
      lightRef={light}
      small={small}
      phase={phase}
      mood={view.done ? "done" : choices || (reply && reply.tone !== "ok") ? "ask" : "calm"}
      from={from}
      label={tell("bar")}
      lang={lang}
    >
      {small ? (
        <div className={styles.fold}>
          {behind}
          {type}
          <div className={styles.bar}>
            {ball}
            {words}
            {controls}
          </div>
        </div>
      ) : (
        <div className={styles.column} data-size={card ? "card" : view.fresh ? undefined : "reply"}>
          {behind}
          {ball}
          {words}
          {view.fresh && !card && !trouble ? (
            <Chips items={ideas(location.pathname, app.catalog, lang)} onPick={(idea) => talk.command(idea)} more={{ label: tell("examples"), onPress: () => talk.show("examples") }} />
          ) : null}
          {type}
          {controls}
        </div>
      )}
    </Stage>,
    host,
  );
}
