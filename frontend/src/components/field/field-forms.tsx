"use client";
import { useActionState, useState, useTransition } from "react";
import { Camera, PenLine } from "lucide-react";
import { FileField } from "@/components/file-field";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { SignaturePad } from "@/components/agreements/sign-form";
import { useT } from "@/components/i18n-provider";
import { megabytes } from "@/lib/files";
import { deleteProjectPhoto, shareProjectPhoto, signProject, uploadProjectPhoto, type FieldState } from "@/lib/field-actions";

type TaskOption = { id: number; name: string };

export function PhotoUploadForm({ project, tasks }: { project: number; tasks: TaskOption[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(uploadProjectPhoto.bind(null, project), {});
  return <form action={action} className="form-stack field-upload" key={state.saved ? state.message : undefined}>
    <div className="form-grid">
      <FileField name="photo" label={t("Photo")} required accept="image/jpeg,image/png,image/webp" capture="environment" maxBytes={megabytes(3)} keep={!state.saved}
        hint={t("JPEG, PNG or WebP, up to 3 MB. On a phone this opens the camera.")} />
      <label className="field">{t("Caption")}<input name="caption" maxLength={200} placeholder={t("North wall after framing")} /></label>
      {tasks.length > 0 && <label className="field">{t("Task (optional)")}<select name="task" defaultValue=""><option value="">{t("Whole project")}</option>{tasks.map((task) => <option key={task.id} value={task.id}>{task.name}</option>)}</select></label>}
    </div>
    <label className="checkbox-row"><input type="checkbox" name="customer_visible" /> {t("Share with the customer")}</label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div><Button disabled={pending}><Camera size={16} aria-hidden="true" />{pending ? t("Uploading…") : t("Add photo")}</Button></div>
  </form>;
}

export function PhotoTools({ project, photo, caption, shared, canDelete }: { project: number; photo: number; caption: string | null; shared: boolean; canDelete: boolean }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [state, setState] = useState<FieldState>({});
  return <div className="photo-tools">
    <Button size="compact" disabled={busy} onClick={() => start(async () => setState(await shareProjectPhoto(project, photo, caption, !shared)))}>
      {busy ? t("Saving…") : shared ? t("Stop sharing") : t("Share with customer")}</Button>
    {canDelete && <DeleteDialog quiet label={t("Delete")} title={t("Delete this photo?")} description={t("The photo is removed for good. It can't be restored from Trash.")} action={deleteProjectPhoto.bind(null, project, photo)} />}
    {state.message && !state.saved && <small role="alert" className="field-error">{t(state.message)}</small>}
  </div>;
}

export function SignoffForm({ area, project, tasks, defaultName }: { area: "staff" | "portal"; project: number; tasks: TaskOption[]; defaultName: string }) {
  const [state, action, pending] = useActionState(signProject.bind(null, area, project), {});
  const [signature, setSignature] = useState("");
  const [open, setOpen] = useState(false);
  const t = useT();
  if (state.saved) return <p className="notice success" role="status">{t(state.message ?? "")}</p>;
  if (!open) return <div><Button onClick={() => setOpen(true)}><PenLine size={16} aria-hidden="true" />{area === "portal" ? t("Sign off on the work") : t("Add a sign-off")}</Button></div>;
  return <Panel className="agreement-sign">
    <h3><PenLine size={18} aria-hidden="true" /> {t("Sign off")}</h3>
    <form action={action} className="form-stack">
      <input type="hidden" name="signature" value={signature} />
      <div className="form-grid">
        <label className="field">{t("Full name")}<input name="name" required maxLength={160} autoComplete="name" defaultValue={defaultName} /></label>
        {tasks.length > 0 && <label className="field">{t("For")}<select name="task" defaultValue=""><option value="">{t("The whole project")}</option>{tasks.map((task) => <option key={task.id} value={task.id}>{task.name}</option>)}</select></label>}
      </div>
      <label className="field">{t("Notes (optional)")}<textarea name="notes" rows={2} maxLength={2000} /></label>
      <div className="field"><span>{t("Signature")}</span><SignaturePad onChange={setSignature} />
        {state.fields?.signature && <small className="field-error">{t(state.fields.signature[0])}</small>}</div>
      <label className="checkbox-row"><input type="checkbox" name="agree" required /> {area === "portal" ? t("I confirm the work described is complete to my satisfaction.") : t("I confirm this work is complete.")} {t("My typed name and drawn signature are my electronic signature.")}</label>
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
        <Button variant="primary" disabled={pending || !signature}>{pending ? t("Signing…") : t("Sign")}</Button></div>
    </form>
  </Panel>;
}
