"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { buttonClass, type ButtonVariant } from "@/components/ui";

type Props = {
  label: ReactNode;
  /** What a screen reader says when the label is only an icon. */
  name?: string;
  icon?: ReactNode;
  variant?: ButtonVariant;
  size?: "normal" | "compact";
  /** Which edge of the button the list lines up with. */
  align?: "start" | "end";
  disabled?: boolean;
  /** Keep the button from taking the cursor out of a text editor. */
  keepFocus?: boolean;
  className?: string;
  children: ReactNode;
};

/** A button that opens a short list of links and buttons (class "menu-item"). Closes on a choice, Escape or a click outside. */
export function Menu({ label, name, icon, variant, size, align = "end", disabled, keepFocus, className, children }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const items = () => [...box.current?.querySelectorAll<HTMLElement>(".menu-list :is(a, button):not(:disabled)") ?? []];

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); trigger.current?.focus(); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if ((event.target as HTMLElement).matches("input, select, textarea")) return;
    event.preventDefault();
    if (!open) { setOpen(true); window.setTimeout(() => items()[0]?.focus(), 0); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (event.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
  }

  return <div className={`menu${className ? ` ${className}` : ""}`} ref={box} onKeyDown={onKeyDown}>
    <button ref={trigger} type="button" className={buttonClass({ variant, size })} aria-label={name} title={name} aria-expanded={open} aria-controls={id} disabled={disabled}
      onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined} onClick={() => setOpen(!open)}>{icon}{label}<ChevronDown size={14} aria-hidden="true" /></button>
    {/* The list stays in the page while closed, so a dialog opened from it isn't taken away with it. */}
    <div id={id} className={`menu-list panel ${align}`} hidden={!open} onClick={(event) => { if ((event.target as HTMLElement).closest("a, button:not([data-stay])")) setOpen(false); }}>{children}</div>
  </div>;
}
