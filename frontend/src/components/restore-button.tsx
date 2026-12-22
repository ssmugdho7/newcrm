"use client";

import { useActionState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "./ui";
import { restoreRecord } from "@/lib/trash-actions";
import { useT } from "@/components/i18n-provider";

export function RestoreButton({ type, id, title }: { type: string; id: number; title: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(restoreRecord.bind(null, type, id), {});
  return <form action={action}>
    <Button size="compact" aria-label={t("Restore {title}", { title })} disabled={pending}><RotateCcw size={15} /> {pending ? t("Restoring…") : t("Restore")}</Button>
    {state.message && <p className="field-error" role="alert">{t(state.message)}</p>}
  </form>;
}
