/**
 * Voice commands, part 18: a place for the stage. Everything outside an open window (a modal
 * `dialog`) is dead to the mouse, so the voice moves into the window on top, and back again.
 */
import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { readScreen, windowOnTop } from "./hands";

type Mover = HTMLElement & { /** Moves an element without stopping what runs in it. */ moveBefore?: (node: Node, before: Node | null) => void };

/** An element of our own to draw in. `colours`: the class with the company's colours. */
export function useHost(root: RefObject<HTMLElement | null>, colours: string): HTMLElement {
  const [host] = useState(() => Object.assign(document.createElement("div"), { className: colours }));
  useLayoutEffect(() => {
    const place = () => {
      const window = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].filter((d) => d.matches(":modal")).at(-1);
      const home: Mover = window ?? document.body;
      const moved = host.parentElement !== home;
      if (moved) {
        if (home.moveBefore && host.isConnected) home.moveBefore(host, null);
        else home.append(host);
      }
      const el = root.current;
      if (!el) return;
      // What comes later lies on top, and a window came later than we did.
      if (moved && el.matches(":popover-open")) el.hidePopover();
      if (!el.matches(":popover-open")) el.showPopover?.();
    };
    place();
    const watch = new MutationObserver(place);
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    // Pressing something of ours is not "outside" an open window, which would close it.
    const keep = (e: Event) => e.stopPropagation();
    const el = root.current;
    el?.addEventListener("pointerdown", keep);
    el?.addEventListener("focusin", keep);
    return () => {
      watch.disconnect();
      el?.removeEventListener("pointerdown", keep);
      el?.removeEventListener("focusin", keep);
      host.remove();
    };
  }, [host, root]);
  return host;
}

/** The help chat takes the whole width there. */
const NARROW = 1100;
const inTheWay = () => windowOnTop() !== null || readScreen().busy || (window.innerWidth < NARROW && document.querySelector("[data-beside]") !== null);

/** Somebody works on a form or in a window: then the voice is a small bar, and covers nothing. */
export function useOver(): boolean {
  const [over, setOver] = useState(inTheWay);
  useEffect(() => {
    let free = 0;
    const timer = window.setInterval(() => {
      const now = inTheWay();
      // Between two pages nothing is open for a moment.
      free = now ? 0 : free + 1;
      if (now || free > 1) setOver(now);
    }, 350);
    return () => window.clearInterval(timer);
  }, []);
  return over;
}
