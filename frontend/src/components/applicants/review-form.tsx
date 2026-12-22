"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteJobApplication, reviewJobApplication } from "@/lib/job-application-actions";
import { statusLabels, type Application } from "@/lib/job-applications";
import { useT } from "@/components/i18n-provider";

export function ReviewApplication({ application }: { application: Application }) {
  const t = useT();
  const [state, action, pending] = useActionState(reviewJobApplication.bind(null, application.id), {});
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Status")}<select name="status" defaultValue={application.status}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
      <label className="field">{t("Rating")}<select name="rating" defaultValue={application.rating ?? ""}><option value="">{t("Not rated")}</option>{[5, 4, 3, 2, 1].map((stars) => <option key={stars} value={stars}>{t("{stars} of 5", { stars })}</option>)}</select></label>
    </div>
    <label className="field">{t("Notes for the team")}<textarea name="staff_notes" rows={5} maxLength={10000} defaultValue={application.staff_notes ?? ""} placeholder={t("Interview notes, who called them, next step")} /></label>
    {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="sales-controls"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button>
      <DeleteDialog quiet label={t("Delete application")} title={t("Delete {name}'s application?", { name: application.name })} description={t("The application and its files are removed for good. Do this when the person asks you to forget them.")} action={deleteJobApplication.bind(null, application.id)} /></div>
  </form>;
}
