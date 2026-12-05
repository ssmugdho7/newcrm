"use client";
import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { removeLeadOption, saveLeadOption } from "@/lib/lead-actions";
import type { LeadSourceOption, LeadStatusOption } from "@/lib/leads";

const outcomes = { open: "Still open", won: "Won", lost: "Lost" } as const;

function OptionForm({ kind, option }: { kind: "statuses" | "sources"; option?: LeadStatusOption | LeadSourceOption }) {
  const [state, action, pending] = useActionState(saveLeadOption.bind(null, kind, option?.id ?? null), {});
  const status = kind === "statuses" ? option as LeadStatusOption | undefined : undefined;
  const [name, setName] = useState(option?.name ?? "");
  const [color, setColor] = useState(status?.color ?? "#2563eb");
  const [outcome, setOutcome] = useState<string>(status?.outcome ?? "open");
  const system = status && (status.key === "won" || status.key === "lost");
  const label = option ? `${option.name}` : kind === "statuses" ? "new status" : "new source";
  return <form action={async (data) => { await action(data); if (!option) setName(""); }}>
    <label className="field">Name<input name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} aria-label={`Name for ${label}`} /></label>
    {kind === "statuses" && <>
      <label className="field">Colour<input type="color" name="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label={`Colour for ${label}`} /></label>
      <label className="field">Outcome<select name="outcome" value={outcome} onChange={(event) => setOutcome(event.target.value)} disabled={system} aria-label={`Outcome for ${label}`}>
        {(["open", "won", "lost"] as const).map((value) => <option key={value} value={value}>{outcomes[value]}</option>)}</select>
        {system && <input type="hidden" name="outcome" value={outcome} />}</label>
    </>}
    <Button type="submit" size="compact" variant={option ? "secondary" : "primary"} disabled={pending}>
      {option ? (pending ? "Saving…" : "Save") : <><Plus size={14} aria-hidden="true" />{pending ? "Adding…" : "Add"}</>}</Button>
    {state.message && <small className="field-error" role="alert">{state.message}{state.fields && ` ${Object.values(state.fields).flat().join(" ")}`}</small>}
    {state.saved && <small className="visually-hidden" role="status">Saved</small>}
  </form>;
}

export function LeadOptionList({ kind, options }: { kind: "statuses" | "sources"; options: (LeadStatusOption | LeadSourceOption)[] }) {
  return <>
    <ul className="option-list">{options.map((option) => <li key={option.id}>
      <OptionForm kind={kind} option={option} />
      {!(kind === "statuses" && (option.key === "won" || option.key === "lost")) &&
        <DeleteDialog label="Remove" title={`Remove ${option.name}?`} quiet
          description={kind === "statuses" ? "Only a status no lead uses can be removed." : "Only a source no lead uses can be removed."}
          action={removeLeadOption.bind(null, kind, option.id)} />}
    </li>)}
      <li><OptionForm kind={kind} /></li>
    </ul>
  </>;
}
