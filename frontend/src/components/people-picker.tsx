"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Search, X } from "lucide-react";
import { initials } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";

type Person = { id: number; name: string };
type Props = {
  name: string;
  legend: string;
  options: Person[];
  /** Who is chosen when the form opens. */
  selected?: number[];
  /** The people on the record now. Anyone who has left the team since stays in the list, so saving doesn't drop them unseen. */
  current?: Person[];
  hint?: string;
  empty?: string;
  error?: string;
  /** Show the search box however short the list is. */
  search?: boolean;
  onChange?: (ids: number[]) => void;
};

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Shorter lists are easier to read than to search. */
const SEARCH_FROM = 9;

/**
 * Choose any number of people (or subcontractors). The chosen ones show at the top with a × to take them off, and
 * the list under them is plain checkboxes that share one name, so a form sends them like any other field.
 */
export function PeoplePicker({ name, legend, options, selected, current = [], hint, empty, error, search, onChange }: Props) {
  const t = useT();
  const start = selected ?? current.map(({ id }) => id);
  const signature = start.join();
  const [chosen, setChosen] = useState(start);
  const [seen, setSeen] = useState(signature);
  // The record changed (after a save, or by somebody else): follow it.
  if (seen !== signature) {
    setSeen(signature);
    setChosen(start);
  }
  const [filter, setFilter] = useState("");
  const box = useRef<HTMLFieldSetElement>(null);
  const people = [...options, ...current.filter(({ id }) => !options.some((person) => person.id === id))];
  const picked = people.filter(({ id }) => chosen.includes(id));
  const needle = plain(filter.trim());
  const shows = (person: Person) => !needle || plain(person.name).includes(needle);
  const found = people.filter(shows);

  function change(next: number[]) {
    setChosen(next);
    onChange?.(next);
  }
  const toggle = (id: number) => change(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);

  /** The button that was pressed goes away. Someone on a keyboard goes on from the list, instead of from the top of the page. */
  function continueFromList(event: MouseEvent, id?: number) {
    if (event.detail > 0) return;
    const row = box.current?.querySelector<HTMLInputElement>(id ? `input[value="${id}"]` : 'input[type="checkbox"]');
    (row?.offsetParent ? row : box.current?.querySelector<HTMLInputElement>('input[type="search"]'))?.focus();
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault(); // Searching must not send the form.
    if (needle && found.length === 1) {
      if (!chosen.includes(found[0].id)) toggle(found[0].id);
      setFilter("");
    }
  }

  // A form that empties itself after an action unticks the boxes behind React's back: tick them again.
  const latest = useRef(chosen);
  useLayoutEffect(() => { latest.current = chosen; }, [chosen]);
  useEffect(() => {
    const form = box.current?.form;
    if (!form) return;
    let timer: ReturnType<typeof setTimeout>;
    const onReset = () => { timer = setTimeout(() => box.current?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((row) => { row.checked = latest.current.includes(Number(row.value)); })); };
    form.addEventListener("reset", onReset);
    return () => { clearTimeout(timer); form.removeEventListener("reset", onReset); };
  }, []);

  return <fieldset className="people-picker" ref={box}>
    <legend>{legend}{picked.length > 0 && <span className="people-count">{t("{count} chosen", { count: picked.length })}</span>}</legend>
    {hint && <p className="field-hint">{hint}</p>}
    {picked.length > 0 && <div className="people-chosen">
      {picked.map((person) => <button type="button" key={person.id} className="people-chip" onClick={(event) => { toggle(person.id); continueFromList(event, person.id); }}>
        <span aria-hidden="true">{person.name}</span><span className="visually-hidden">{t("Remove {name}", { name: person.name })}</span><X size={14} aria-hidden="true" /></button>)}
      {picked.length > 1 && <button type="button" className="people-clear" onClick={(event) => { change([]); continueFromList(event); }}>{t("Clear all")}</button>}
    </div>}
    {(search || people.length >= SEARCH_FROM) && <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Find a name")}</span>
      <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} onKeyDown={onKey} placeholder={t("Find a name…")} autoComplete="off" /></label>}
    {people.length ? <div className="people-list">{people.map((person) => <label key={person.id} className="people-option" hidden={!shows(person)}>
      <input type="checkbox" name={name} value={person.id} checked={chosen.includes(person.id)} onChange={() => toggle(person.id)} />
      <span className={`avatar tone-${person.id % 5}`} aria-hidden="true">{initials(person.name)}</span><span>{person.name}</span></label>)}
      {!found.length && <p className="muted" role="status">{t("Nobody matches that name.")}</p>}
    </div> : <p className="muted">{empty ?? t("No staff available.")}</p>}
    {error && <small className="field-error" role="alert">{t(error)}</small>}
  </fieldset>;
}

/** The first message about a list of people, whether it is about the list or one of the names in it. */
export function listError(fields: Record<string, string[]> | undefined, name: string) {
  return fields?.[name]?.[0] ?? Object.entries(fields ?? {}).find(([key]) => key.startsWith(`${name}.`))?.[1][0];
}
