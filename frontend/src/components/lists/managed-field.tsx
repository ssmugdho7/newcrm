"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useT } from "@/components/i18n-provider";
import { managedLists, type ListEntry, type ListName } from "@/lib/managed-lists";
import { useAfterReset } from "@/lib/use-after-reset";
import { ListPlus } from "./list-plus";

type Choice = { value: string; label: string };
type Props = {
  list: ListName; label: string; name: string;
  options: Choice[];
  /** Chosen when the form opens, for a form that doesn't follow the field itself. */
  start?: string;
  value?: string;
  onChange?: (value: string) => void;
  /** Choices before the list, such as "No group". */
  first?: ReactNode;
  required?: boolean; disabled?: boolean; invalid?: boolean; describedBy?: string; id?: string;
  /** What stands under the field: a hint or what is wrong. */
  children?: ReactNode;
};

/** A field whose choices the company keeps itself, with the "+" to add one or change a name for whoever may. */
export function ManagedField({ list, label, name, options, start = "", value, onChange, first, required, disabled, invalid, describedBy, id, children }: Props) {
  const t = useT();
  const own = useId();
  const field = id ?? own;
  const select = useRef<HTMLSelectElement>(null);
  const [picked, setPicked] = useState(start);
  // What was added or renamed here, for as long as this form is open. The page brings the rest.
  const [here, setHere] = useState<Choice[]>([]);
  const chosen = value ?? picked;
  const choose = (next: string) => { setPicked(next); onChange?.(next); };
  const learn = ({ value: key, name: text }: ListEntry) => setHere((now) => [...now.filter((item) => item.value !== key), { value: key, label: managedLists[list].translated ? t(text) : text }]);
  useAfterReset(select, () => { if (select.current) select.current.value = chosen; });
  const all = [...options.map((option) => here.find((item) => item.value === option.value) ?? option), ...here.filter((item) => !options.some((option) => option.value === item.value))];
  return <div className="field"><label htmlFor={field}>{label}</label>
    <span className="beside"><select id={field} ref={select} name={name} value={chosen} required={required} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={(event) => choose(event.target.value)}>
      {first}{all.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
      {!disabled && <ListPlus list={list} onRenamed={learn} onAdded={(entry) => { learn(entry); choose(entry.value); }} />}</span>
    {children}</div>;
}
