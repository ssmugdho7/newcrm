"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setCustomerActive } from "@/lib/customer-actions";
import { useT } from "@/components/i18n-provider";

/** The legacy on/off switch: an inactive customer keeps every record, but its contacts can't use the portal. */
export function ActiveSwitch({ id, name, active }: { id: number; name: string; active: boolean }) {
  const t = useT();
  const [shown, show] = useOptimistic(active);
  const [error, setError] = useState("");
  const [saving, start] = useTransition();
  return <><input type="checkbox" role="switch" className="switch" checked={shown} disabled={saving} aria-label={t("{name} is active", { name })}
    onChange={(event) => { const next = event.target.checked; start(async () => { show(next); setError((await setCustomerActive(id, next)).message ?? ""); }); }} />
    {error && <small className="field-error" role="alert">{t(error)}</small>}</>;
}
