"use client";

import { useRef, useState } from "react";
import { useT } from "@/components/i18n-provider";
import { ListPlus } from "@/components/lists/list-plus";
import type { ListEntry } from "@/lib/managed-lists";
import { useAfterReset } from "@/lib/use-after-reset";

type Group = { id: number; name: string };
type Props = { groups: Group[]; /** The ones the customer is in now. */ current?: Group[]; legend?: string; error?: string };

/** The customer's groups as boxes to tick, with a button to add a group on the spot, which is ticked at once. */
export function GroupsField({ groups, current = [], legend, error }: Props) {
  const t = useT();
  const box = useRef<HTMLFieldSetElement>(null);
  const start = current.map(({ id }) => id), signature = start.join();
  const [ticked, setTicked] = useState(start);
  const [seen, setSeen] = useState(signature);
  // Saved here or changed by somebody else: follow it.
  if (seen !== signature) {
    setSeen(signature);
    setTicked(start);
  }
  // What was added or renamed here, for as long as this form is open. The page brings the rest.
  const [here, setHere] = useState<Group[]>([]);
  const learn = ({ id, name }: ListEntry) => setHere((now) => [...now.filter((group) => group.id !== id), { id, name }]);
  const all = [...groups.map((group) => here.find(({ id }) => id === group.id) ?? group), ...here.filter(({ id }) => !groups.some((group) => group.id === id))].sort((a, b) => a.name.localeCompare(b.name));
  useAfterReset(box, () => box.current?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((row) => { row.checked = ticked.includes(Number(row.value)); }));
  return <fieldset className="staff-picker groups-field" ref={box}><legend>{legend ?? t("Groups")}</legend>
    {/* Says the boxes were on the form, so a customer can also leave the last group. */}
    <input type="hidden" name="has_groups" value="1" />
    {!all.length && <p>{t("No groups yet.")}</p>}
    <div className="staff-options">{all.map((group) => <label className="staff-option" key={group.id}><input type="checkbox" name="group_ids" value={group.id} checked={ticked.includes(group.id)}
      onChange={(event) => setTicked(event.target.checked ? [...ticked, group.id] : ticked.filter((id) => id !== group.id))} /> {group.name}</label>)}
      <ListPlus list="customer-groups" text={t("Add group")} onRenamed={learn} onAdded={(entry) => { learn(entry); setTicked((now) => [...now, entry.id]); }} /></div>
    {error && <small className="field-error" role="alert">{t(error)}</small>}
  </fieldset>;
}
