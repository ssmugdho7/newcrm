"use client";

import { useActionState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "./ui";
import { restoreRecord } from "@/lib/trash-actions";

export function RestoreButton({ type, id, title }: { type: string; id: number; title: string }) {
  const [state, action, pending] = useActionState(restoreRecord.bind(null, type, id), {});
  return <form action={action}>
    <Button size="compact" aria-label={`Restore ${title}`} disabled={pending}><RotateCcw size={15} /> {pending ? "Restoring…" : "Restore"}</Button>
    {state.message && <p className="field-error" role="alert">{state.message}</p>}
  </form>;
}
