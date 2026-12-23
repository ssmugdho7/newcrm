"use client";

import { useActionState, useEffect, useId, useRef, type ReactNode } from "react";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui";
import type { ProjectActionState } from "@/lib/project-actions";

type Props = { title: string; submit: string; action: (state: ProjectActionState, data: FormData) => Promise<ProjectActionState>; onClose: () => void; children: ReactNode };

/** A short form over the page. It closes when it is saved. */
export function FormDialog({ title, submit, action, onClose, children }: Props) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [state, save, busy] = useActionState(async (previous: ProjectActionState, data: FormData) => {
    const result = await action(previous, data);
    if (result.saved) dialog.current?.close();
    return result;
  }, {});
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  // A submit handler keeps what was typed when something has to be corrected; a form action would empty the fields.
  return <dialog ref={dialog} className="send-dialog panel" aria-labelledby={heading} onClose={onClose} onCancel={(event) => { if (busy) event.preventDefault(); }}>
    <h2 id={heading}>{title}</h2>
    <form className="form-stack" onReset={(event) => event.preventDefault()} action={save}>
      {children}
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{t("Cancel")}</Button><Button variant="primary" disabled={busy}>{busy ? t("Saving…") : submit}</Button></div>
    </form>
  </dialog>;
}
