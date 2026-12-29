"use client";
import { createContext, use } from "react";
import { usePathname } from "@/platform/router";

/** What the page is called in the menu. Empty for a page inside another one, like one customer. */
export const PageName = createContext("");

const times = (count: number) => Array.from({ length: count }, (_, index) => index);

const Rows = ({ count = 9 }: { count?: number }) => <div className="panel waiting-table">{times(count).map((row) => <div key={row}>{times(5).map((cell) => <i key={cell} className="waiting-line" />)}</div>)}</div>;
const Cards = ({ count = 4 }: { count?: number }) => <div className="waiting-cards">{times(count).map((card) => <div key={card} className="panel"><i className="waiting-bar" /><i className="waiting-line" /></div>)}</div>;
const Lines = ({ count = 5 }: { count?: number }) => <div className="panel part-waiting"><i className="waiting-bar" />{times(count).map((line) => <i key={line} className="waiting-line" />)}</div>;

/** Its address says what a page looks like: a form, one record, an overview or a list. */
function shapeOf(path: string): "form" | "record" | "home" | "list" {
  if (/\/(new|edit|import|settings|profile|appearance|convert)(\/|$)/.test(path)) return "form";
  if (/\/\d+(\/|$)/.test(path)) return "record";
  return /^\/(admin|portal)$|\/(calendar|reports|accounting|time|team|statement)$/.test(path) ? "home" : "list";
}

/** Stands there from the click until the page has its data: its name, and its shape. */
export function PageWaiting() {
  const name = use(PageName);
  const shape = shapeOf(usePathname());
  const title = <div className="waiting-name">{name || <i className="waiting-bar" />}</div>;
  return <div className="waiting" data-page-waiting={shape} aria-busy="true"><div className="waiting" aria-hidden="true">
    {shape === "record" ? <><div className="waiting-row"><i className="waiting-dot" /><div className="waiting-stack"><i className="waiting-bar" /><i className="waiting-line" /></div></div><Cards /><Lines count={6} /><Lines /></>
      : shape === "form" ? <>{title}<div className="panel waiting-fields">{times(8).map((field) => <div key={field} className="waiting-stack"><i className="waiting-line" /><i className="waiting-chip" /></div>)}</div></>
        : shape === "home" ? <>{title}<Cards /><Lines count={7} /><Rows count={4} /></>
          : <>{title}<div className="waiting-row"><i className="waiting-chip" /><i className="waiting-chip" /><i className="waiting-chip" /></div><Rows /></>}
  </div></div>;
}
