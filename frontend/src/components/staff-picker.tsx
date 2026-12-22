"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import type { StaffMember } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";

const SEARCH_FROM = 9;

type StaffPickerProps = {
  name: string;
  legend: string;
  options: StaffMember[];
  selected?: number[];
  hint?: string;
  /** Shown when there is nobody to choose. */
  empty?: string;
  /** Keep the ticks when the form resets after an error. Only for forms that go away, or reload, once they save. */
  keepOnReset?: boolean;
  /** Error messages. */
  children?: ReactNode;
};

/** Ticks for any number of people (or companies). Long lists get a search box; the count and Clear show what is chosen. */
export function StaffCheckboxes({ name, legend, options, selected = [], hint, empty, keepOnReset = false, children }: StaffPickerProps) {
  const t = useT();
  const list = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(() => options.filter(({ id }) => selected.includes(id)).length);
  const [query, setQuery] = useState("");
  const boxes = () => Array.from(list.current?.querySelectorAll<HTMLInputElement>("input[type=checkbox]") ?? []);
  const recount = useCallback(() => setCount(list.current?.querySelectorAll("input:checked").length ?? 0), []);

  // Saving a form puts its fields back to how they were sent by the server; the count follows the ticks.
  useEffect(() => {
    const form = list.current?.closest("form");
    const listener = () => {
      const ticked = boxes().filter((box) => box.checked).map((box) => box.value);
      queueMicrotask(() => { // the browser resets the ticks just after this event
        if (keepOnReset) boxes().forEach((box) => { box.checked = ticked.includes(box.value); });
        recount();
      });
    };
    form?.addEventListener("reset", listener);
    return () => form?.removeEventListener("reset", listener);
  }, [keepOnReset, recount]);

  const wanted = query.trim().toLowerCase();
  const matches = (person: StaffMember) => person.name.toLowerCase().includes(wanted);
  return <fieldset className="staff-picker"><legend>{legend}</legend>
    {hint && <p>{hint}</p>}
    {options.length ? <>
      {options.length >= SEARCH_FROM && <label className="staff-search"><Search size={15} aria-hidden="true" />
        <input type="search" value={query} placeholder={t("Find by name")} aria-label={t("Find by name in {list}", { list: legend })} autoComplete="off"
          onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>}
      <div className="staff-options" ref={list} onChange={recount}>{options.map((person) =>
        <label className="staff-option" key={person.id} data-filtered={wanted && !matches(person) ? "" : undefined}>
          <input type="checkbox" name={name} value={person.id} defaultChecked={selected.includes(person.id)} /> {person.name}
        </label>)}</div>
      {wanted && !options.some(matches) && <p>{t("Nobody by that name.")}</p>}
      {count > 0 && <p className="staff-count"><span aria-live="polite">{t("{count} selected", { count })}</span>
        <button type="button" className="link-button" aria-label={t("Clear {list}", { list: legend })} onClick={() => { boxes().forEach((box) => { box.checked = false; }); recount(); }}>{t("Clear")}</button></p>}
    </> : <p>{empty ?? t("No staff available.")}</p>}
    {children}
  </fieldset>;
}
