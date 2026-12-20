"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteJobApplication, reviewJobApplication } from "@/lib/job-application-actions";
import { statusLabels, type Application } from "@/lib/job-applications";

export function ReviewApplication({ application }: { application: Application }) {
  const [state, action, pending] = useActionState(reviewJobApplication.bind(null, application.id), {});
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Status<select name="status" defaultValue={application.status}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="field">Rating<select name="rating" defaultValue={application.rating ?? ""}><option value="">Not rated</option>{[5, 4, 3, 2, 1].map((stars) => <option key={stars} value={stars}>{stars} of 5</option>)}</select></label>
    </div>
    <label className="field">Notes for the team<textarea name="staff_notes" rows={5} maxLength={10000} defaultValue={application.staff_notes ?? ""} placeholder="Interview notes, who called them, next step" /></label>
    {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="sales-controls"><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      <DeleteDialog quiet label="Delete application" title={`Delete ${application.name}'s application?`} description="The application and its files are removed for good. Do this when the person asks you to forget them." action={deleteJobApplication.bind(null, application.id)} /></div>
  </form>;
}
