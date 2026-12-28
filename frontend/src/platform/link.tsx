"use client";
import type { AnchorHTMLAttributes, MouseEvent, Ref } from "react";
import { navigator } from "./engine";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string; replace?: boolean; ref?: Ref<HTMLAnchorElement>;
  /** false: the page stays where it is, for tabs and "show more". */ scroll?: boolean;
  /** false: its code is not loaded before the press. */ prefetch?: boolean;
};

/** A link to another page of the CRM: opens it without loading the whole CRM again. */
export default function Link({ href, replace = false, scroll = true, prefetch = true, onClick, onPointerEnter, onFocus, ...rest }: Props) {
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
  return <a href={href} {...rest} onClick={press} onPointerEnter={(event) => { onPointerEnter?.(event); soon(); }} onFocus={(event) => { onFocus?.(event); soon(); }} />;
}
