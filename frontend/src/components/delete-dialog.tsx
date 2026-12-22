"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { Button } from "./ui";
import { useT } from "./i18n-provider";

type DeleteState = { message?: string; saved?: boolean };
type DeleteDialogProps = {
  label: string;
  title: string;
  description: string;
  action: (state: DeleteState, data: FormData) => Promise<DeleteState>;
  submitLabel?: string;
  quiet?: boolean;
  /** Also asks for the person's own password, for changes that need it (sent as current_password). */
  confirmPassword?: boolean;
};

export function DeletePrompt({ title, description, action, submitLabel, confirmPassword, onClose }: Omit<DeleteDialogProps, "label" | "quiet"> & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  const [state, formAction, pending] = useActionState(action, {});
  const titleId = useId();
  const t = useT();
  const descriptionId = useId();

  useEffect(() => {
    const instance = dialog.current;
    if (instance && !instance.open) instance.showModal();
  }, []);

  useEffect(() => {
    if (state.saved) dialog.current?.close();
  }, [state.saved]);

  return <dialog ref={dialog} className="delete-dialog panel" aria-labelledby={titleId} aria-describedby={descriptionId}
    onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <div className="delete-dialog-title"><span className="danger-icon" aria-hidden="true"><Trash2 size={20} /></span><h2 id={titleId}>{title}</h2></div>
    <p id={descriptionId}>{description}</p>
    <form action={formAction} className="form-stack">
      <label className="field">{t("Type DELETE to confirm")}
        <input name="confirmation" value={value} onChange={(event) => setValue(event.target.value)}
          autoFocus required autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={12} />
      </label>
      {confirmPassword && <label className="field">{t("Your CRM password")}
        <input name="current_password" type="password" required autoComplete="current-password" maxLength={255} />
      </label>}
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions">
        <Button type="button" disabled={pending} onClick={() => dialog.current?.close()}>{t("Cancel")}</Button>
        <Button variant="danger" type="submit" disabled={pending || value !== "DELETE"}>{pending ? t("Working…") : submitLabel ?? t("Delete")}</Button>
      </div>
    </form>
  </dialog>;
}

export function DeleteDialog({ label, quiet, ...props }: DeleteDialogProps) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant={quiet ? "ghost" : "danger"} size={quiet ? "compact" : "normal"}
      className={quiet ? "danger-text" : undefined} onClick={() => setOpen(true)}><Trash2 size={16} /> {label}</Button>
    {/* The prompt has its own form, so it renders at the end of the page: a form inside an edit form never submits. */}
    {open && createPortal(<DeletePrompt {...props} onClose={() => setOpen(false)} />, document.body)}
  </>;
}
