"use client";

/**
 * Voice commands, part 14: the stage. What people see while they talk with the CRM: the ball, the
 * answer in large words that light up as they are spoken, and a card with the numbers behind it.
 * Over a form or a window it folds into a small bar, so that nothing they work on is covered.
 * It only shows; everything is decided in voice-bar.tsx.
 */
import { ChevronRight, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { Light, type Mood, type Phase } from "./light";
import styles from "./stage.module.css";

export type Row = { title: string; detail?: string; value?: string; href?: string };
/** The numbers behind an answer. */
export type Card = { title: string; rows: Row[]; /** Where all of them are. */ all?: { label: string; href: string } };

/** Rows shown in a card; the rest is behind "See all". */
export const ROWS = 4;

/* ------------------------------------------------------------------ the root: glow, ball and place */

/** The part of the window the page itself takes, without the menu beside it. */
function usePlace(): { left: number; width: number } | null {
  const [place, setPlace] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const look = () => {
      const r = document.querySelector("main")?.getBoundingClientRect();
      const wide = document.documentElement.clientWidth;
      const left = r && r.width >= Math.min(320, wide) ? Math.max(0, r.left) : 0;
      const width = r && r.width >= Math.min(320, wide) ? Math.min(r.right, wide) - left : wide;
      setPlace((old) => (old && Math.abs(old.left - left) < 1 && Math.abs(old.width - width) < 1 ? old : { left, width }));
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(document.documentElement);
    // Another page brings another `main`.
    const timer = window.setInterval(look, 700);
    return () => {
      watch.disconnect();
      window.clearInterval(timer);
    };
  }, []);
  return place;
}

/** Everything of the voice lies over the page, in the top layer. Clicks go through to the page, except on its own buttons. */
export function Stage({
  rootRef,
  lightRef,
  small,
  phase,
  mood,
  from,
  label,
  lang,
  children,
}: {
  rootRef: RefObject<HTMLElement | null>;
  lightRef: RefObject<Light | null>;
  /** The bar instead of the stage. */ small: boolean;
  phase: Phase;
  mood: Mood;
  /** The button that was pressed: the ball comes out of it. */ from?: DOMRect | null;
  label: string;
  lang: string;
  children: ReactNode;
}) {
  const ball = useRef<HTMLCanvasElement>(null);
  const edge = useRef<HTMLCanvasElement>(null);
  const start = useRef(from);
  const place = usePlace();

  useEffect(() => {
    const el = rootRef.current!;
    const made = new Light(el, ball.current!, edge.current!, start.current);
    lightRef.current = made;
    el.toggleAttribute("data-flat", made.flat);
    return () => {
      lightRef.current = null;
      made.end();
    };
  }, [rootRef, lightRef]);
  useEffect(() => {
    lightRef.current?.set(phase, mood);
  }, [lightRef, phase, mood]);
  // The ball follows the button it stands for. That is another element when the stage folds.
  useEffect(() => {
    lightRef.current?.live(rootRef.current?.querySelector<HTMLElement>("[data-ball]") ?? null);
  });

  return (
    // `aria-live` keeps it within reach of a screen reader while a window is open: windows hide everything else.
    <section ref={rootRef} popover="manual" aria-live="off" data-voice="" data-look={small ? "bar" : "stage"} data-phase={phase} className={`${styles.root} no-print`} aria-label={label} lang={lang}>
      <canvas ref={edge} className={styles.edge} aria-hidden="true" />
      <div className={styles.place} style={place ? { left: place.left, width: place.width } : undefined}>
        {children}
      </div>
      <canvas ref={ball} className={styles.ball} aria-hidden="true" />
    </section>
  );
}

/** Where the ball lives. Pressing it pauses, wakes up, or skips what is being said. */
export function Ball({ label, onPress }: { label: string; onPress: () => void }) {
  return <button type="button" data-ball="" className={styles.home} onClick={onPress} aria-label={label} title={label} />;
}

/* ------------------------------------------------------------------ words */

/** Every word, and the letter it begins at. */
const wordsOf = (line: string) => [...line.matchAll(/\S+/g)].map((m) => ({ word: m[0], from: m.index }));

/** `read`: how much of it has been said, from 0 to 1. The words after that wait in a lighter colour. */
export function Answer({ line, read, className }: { line: string; read: number; className?: string }) {
  const words = useMemo(() => wordsOf(line), [line]);
  const until = read * line.length;
  return (
    <div className={`${styles.answer} ${className ?? ""}`} data-long={line.length > 120 || undefined}>
      {words.map(({ word, from }, i) => (
        <span key={`${i}${word}`} data-read={read >= 1 || from < until ? "" : undefined}>
          {word}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </div>
  );
}

export function Chips({ items, onPick, more }: { items: string[]; onPick: (text: string) => void; more?: { label: string; onPress: () => void } }) {
  return (
    <div className={styles.chips}>
      {items.map((item) => (
        <button key={item} type="button" onClick={() => onPick(item)}>
          {item}
        </button>
      ))}
      {more ? (
        <button type="button" data-more="" onClick={more.onPress}>
          {more.label}
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ cards */

export function Sheet({ title, close, onClose, children, wide }: { title: string; close: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className={styles.card} role="group" aria-label={title} data-wide={wide || undefined}>
      <div className={styles.head}>
        <b>{title}</b>
        <button type="button" className={styles.cross} onClick={onClose} aria-label={close} title={close}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  );
}

function Line({ row, before, onOpen }: { row: Row; before?: ReactNode; onOpen?: () => void }) {
  const inside = (
    <>
      {before}
      <span className={styles.what}>
        <span>{row.title}</span>
        {row.detail ? <small>{row.detail}</small> : null}
      </span>
      {row.value ? <span className={styles.value}>{row.value}</span> : null}
    </>
  );
  return onOpen ? (
    <button type="button" className={styles.line} onClick={onOpen}>
      {inside}
    </button>
  ) : (
    <div className={styles.line}>{inside}</div>
  );
}

/** What stands behind the answer: a few rows, and the way to all of them. */
export function Numbers({ card, close, onClose, onPick, onAll }: { card: Card; close: string; onClose: () => void; onPick: (n: number) => void; onAll: () => void }) {
  return (
    <Sheet title={card.title} close={close} onClose={onClose}>
      {card.rows.length ? (
        <ul className={styles.rows}>
          {card.rows.slice(0, ROWS).map((row, i) => (
            <li key={`${i}${row.title}`}>
              <Line row={row} onOpen={row.href ? () => onPick(i + 1) : undefined} />
            </li>
          ))}
        </ul>
      ) : null}
      {card.all ? (
        <button type="button" className={styles.all} onClick={onAll}>
          {card.all.label}
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      ) : null}
    </Sheet>
  );
}

/** Several things fit: say its number, or tap it. */
export function Choices({ items, onPick }: { items: Row[]; onPick: (n: number) => void }) {
  return (
    <div className={styles.card} data-plain="">
      <ol className={styles.rows}>
        {items.map((row, i) => (
          <li key={`${i}${row.title}`}>
            <Line row={row} before={<b className={styles.number}>{i + 1}</b>} onOpen={() => onPick(i + 1)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ settings */

export type Option<T extends string | number> = { value: T; label: string };
export function Segments<T extends string | number>({ label, options, value, onPick }: { label: string; options: Option<T>[]; value: T; onPick: (value: T) => void }) {
  return (
    <div className={styles.setting}>
      <span>{label}</span>
      <div role="group" aria-label={label} className={styles.segments}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
export function Slider({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className={styles.setting}>
      <span>{label}</span>
      <input type="range" min={0} max={100} step={5} value={value} onChange={(e) => onChange(Number(e.currentTarget.value))} />
    </label>
  );
}
export function Pick({ label, options, value, onPick }: { label: string; options: Option<string>[]; value: string; onPick: (value: string) => void }) {
  return (
    <label className={styles.setting}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onPick(e.currentTarget.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={styles.setting} onClick={() => onChange(!on)}>
      <span>{label}</span>
      <i aria-hidden="true" />
    </button>
  );
}

/** Typing instead of talking, or putting right what was heard. */
export function TypeBox({ label, go, first, focus, onSend }: { label: string; go: string; first?: string; focus?: boolean; onSend: (text: string) => void }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus) return;
    box.current?.focus();
    box.current?.select();
  }, [focus]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const text = box.current!.value.trim();
    if (text) onSend(text);
    box.current!.value = "";
  };
  return (
    <form className={styles.type} onSubmit={send}>
      <input ref={box} name="command" defaultValue={first} aria-label={label} placeholder={label} autoComplete="off" maxLength={200} />
      <button type="submit">{go}</button>
    </form>
  );
}
