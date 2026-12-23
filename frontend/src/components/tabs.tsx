"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";

export type Tab = { id: string; label: string; count?: number; content: ReactNode };

/** Panels behind a row of tabs, as on the legacy record pages. The open one is kept in the address (?tab=). */
export function Tabs({ label, tabs, start }: { label: string; tabs: Tab[]; start?: string }) {
  const ids = tabs.map(({ id }) => id);
  const [open, setOpen] = useState(start && ids.includes(start) ? start : ids[0]);
  const show = (id: string) => {
    setOpen(id);
    window.history.replaceState(null, "", `${window.location.pathname}${id === ids[0] ? "" : `?tab=${id}`}`);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const next = ids[(ids.indexOf(open) + (event.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length];
    show(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return <>
    <div className="contract-tabs no-print" role="tablist" aria-label={label} onKeyDown={onKeyDown}>{tabs.map(({ id, label: name, count }) =>
      <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={open === id} aria-controls={`panel-${id}`} tabIndex={open === id ? 0 : -1} onClick={() => show(id)}>{name}{count ? <span className="count">{count}</span> : null}</button>)}</div>
    {tabs.map(({ id, content }) => <div key={id} hidden={open !== id} id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} className="contract-tab">{content}</div>)}
  </>;
}
