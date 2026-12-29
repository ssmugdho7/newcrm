"use client";
import { useRef, type AnchorHTMLAttributes, type MouseEvent, type PointerEvent, type Ref } from "react";
import { navigator } from "./engine";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string; replace?: boolean; ref?: Ref<HTMLAnchorElement>;
  /** false: the page stays where it is, for tabs and "show more". */ scroll?: boolean;
  /** false: nothing is loaded before the press. */ prefetch?: boolean;
  /** For the menu: the page is worked out, with its data, while the pointer rests on the link. */ ahead?: boolean;
};

/** A link to another page of the CRM: opens it without loading the whole CRM again. */
export default function Link({ href, replace = false, scroll = true, prefetch = true, ahead = false, onClick, onPointerEnter, onPointerLeave, onPointerDown, onFocus, ...rest }: Props) {
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const press = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    const { target } = rest;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (target && target !== "_self") || rest.download !== undefined) return;
    const to = new URL(href, location.href);
    // Only another place on this page: the browser does that itself.
    if (to.origin !== location.origin || (to.hash && to.pathname === location.pathname && to.search === location.search)) return;
    event.preventDefault();
    navigator[replace ? "replace" : "push"](href, { scroll });
  };
  const soon = () => { if (prefetch) navigator.prefetch(href); };
  const enter = (event: PointerEvent<HTMLAnchorElement>) => {
    onPointerEnter?.(event);
    soon();
    // Not for everything the pointer only passes on its way.
    if (prefetch && ahead && event.pointerType === "mouse") { clearTimeout(resting.current); resting.current = setTimeout(() => navigator.prepare(href), 90); }
  };
  // Between pressing the button and letting it go there is a tenth of a second. A finger may only be scrolling.
  const down = (event: PointerEvent<HTMLAnchorElement>) => {
    onPointerDown?.(event);
    if (prefetch && event.pointerType === "mouse" && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && rest.download === undefined && (!rest.target || rest.target === "_self")) navigator.prepare(href);
  };
  return <a href={href} {...rest} onClick={press} onPointerEnter={enter} onPointerLeave={(event) => { onPointerLeave?.(event); clearTimeout(resting.current); }} onPointerDown={down} onFocus={(event) => { onFocus?.(event); soon(); }} />;
}
