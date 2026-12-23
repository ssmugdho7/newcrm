"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useT } from "@/components/i18n-provider";

type Props = { label: string; name?: string; value: string; options: { value: string; label: string }[]; pill: (value: string) => string; save: (value: string) => Promise<{ saved?: boolean; message?: string }> };

/** A list in a row that saves as soon as another choice is made, and goes back when that didn't work. */
export function InstantSelect({ label, name, value, options, pill, save }: Props) {
  const t = useT();
  const [shown, show] = useOptimistic(value);
  const [message, setMessage] = useState<{ text: string; saved: boolean }>();
  const [saving, start] = useTransition();
  return <span className="status-form">
    <select name={name} aria-label={label} className={pill(shown)} value={shown} disabled={saving} onChange={(event) => { const next = event.target.value; start(async () => {
      show(next);
      const result = await save(next);
      setMessage(result.saved ? { text: "Saved", saved: true } : { text: result.message ?? "The change could not be saved. Try again.", saved: false });
    }); }}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
    {message && <small className={message.saved ? "visually-hidden" : "field-error"} role={message.saved ? "status" : "alert"}>{t(message.text)}</small>}
  </span>;
}
