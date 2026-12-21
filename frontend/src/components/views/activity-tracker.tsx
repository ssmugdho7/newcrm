"use client";
import { useEffect } from "react";

const idleAfter = 5 * 60_000;

/** Counts the signed-in staff member's active time: once a minute, only from the tab they are looking at. */
export function ActivityTracker() {
  useEffect(() => {
    let lastInput = Date.now();
    let reported: boolean | null = null;
    const touch = () => { lastInput = Date.now(); };
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      const active = Date.now() - lastInput < idleAfter;
      if (!active && reported === false) return;
      reported = active;
      fetch("/staff-activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active }) }).catch(() => undefined);
    };
    const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true, capture: true }));
    beat();
    const timer = window.setInterval(beat, 60_000);
    return () => { window.clearInterval(timer); events.forEach((name) => window.removeEventListener(name, touch, { capture: true })); };
  }, []);
  return null;
}
