"use client";
import { useActionState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deletePermit, savePermit, type DeliveryState } from "@/lib/delivery-actions";
import type { PermitStage, ProjectPermit, ProjectPermits as Permits } from "@/lib/delivery";

function Notice({ state }: { state: DeliveryState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

const stageTone: Record<PermitStage, string> = { planned: "pill-draft", plan_review: "pill-draft", issued: "pill-published", rough: "pill-published", final_passed: "pill-completed" };
const day = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`)) : null;

function PermitFields({ permit, stages }: { permit?: ProjectPermit; stages: Record<PermitStage, string> }) {
  return <>
    <div className="form-grid">
      <label className="field">Permit type<input name="permit_type" required maxLength={100} defaultValue={permit?.permit_type} placeholder="Roofing, electrical…" /></label>
      <label className="field">Stage<select name="stage" defaultValue={permit?.stage ?? "planned"}>
        {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="field">Permit number (optional)<input name="permit_number" maxLength={100} defaultValue={permit?.permit_number ?? ""} /></label>
      <label className="field">City or county (optional)<input name="jurisdiction" maxLength={191} defaultValue={permit?.jurisdiction ?? ""} /></label>
      <label className="field">Applied<input type="date" name="applied_on" defaultValue={permit?.applied_on ?? ""} /></label>
      <label className="field">Issued<input type="date" name="issued_on" defaultValue={permit?.issued_on ?? ""} /></label>
      <label className="field">Expires<input type="date" name="expires_on" defaultValue={permit?.expires_on ?? ""} /></label>
      <label className="field">Final inspection passed on<input type="date" name="final_passed_on" defaultValue={permit?.final_passed_on ?? ""} /></label>
    </div>
    <small className="field-hint">The pass date is kept only when the stage is Final inspection passed. Left empty, it&apos;s today.</small>
    <label className="field">Notes (optional)<textarea name="notes" rows={2} maxLength={5000} defaultValue={permit?.notes ?? ""} placeholder="Inspector, phone, what they asked for…" /></label>
  </>;
}

function PermitCard({ project, permit, stages, editable }: { project: number; permit: ProjectPermit; stages: Record<PermitStage, string>; editable: boolean }) {
  const [state, action, pending] = useActionState(savePermit.bind(null, project, permit.id, permit.revision), {});
  const facts = [permit.permit_number && `No. ${permit.permit_number}`, permit.jurisdiction, permit.issued_on && `Issued ${day(permit.issued_on)}`,
    permit.expires_on && `Expires ${day(permit.expires_on)}`, permit.final_passed_on && `Passed ${day(permit.final_passed_on)}`].filter(Boolean).join(" · ");
  return <li><details className="tax-rate">
    <summary><strong>{permit.permit_type}</strong><span className={`pill ${stageTone[permit.stage]}`}>{permit.stage_label}</span></summary>
    {facts && <p className="muted">{facts}</p>}
    {editable ? <form action={action} className="form-stack" key={permit.revision}>
      <PermitFields permit={permit} stages={stages} />
      <Notice state={state} />
      <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save permit"}</Button>
        <DeleteDialog quiet label="Remove permit" title={`Remove the ${permit.permit_type} permit?`} description="It's deleted from this project. If the project needs a permit, it still can't be finished without one."
          action={deletePermit.bind(null, project, permit.id)} submitLabel="Remove" /></div>
    </form> : permit.notes && <p className="delivery-text">{permit.notes}</p>}
  </details></li>;
}

/** Permits and inspections on a project, and whether the final inspection gate lets it finish. */
export function ProjectPermits({ project, permits, editable }: { project: number; permits: Permits; editable: boolean }) {
  const [state, action, pending] = useActionState(savePermit.bind(null, project, null, null), {});
  const { permit_required: required, can_finish: canFinish, stages } = permits.meta;
  return <Panel className="field-panel" aria-labelledby="permits-heading"><div className="panel-heading"><h2 id="permits-heading"><ClipboardCheck size={18} aria-hidden="true" /> Permits and inspections</h2></div>
    {required && <p className={canFinish ? "notice success" : "notice"} role="status">{canFinish
      ? "Every permit has passed final inspection. The project can be finished."
      : "This project needs a permit. It can't be finished until each permit is recorded as Final inspection passed."}</p>}
    {permits.data.length ? <ul className="tax-rate-list">{permits.data.map((permit) => <PermitCard key={permit.id} project={project} permit={permit} stages={stages} editable={editable} />)}</ul>
      : <p className="muted">No permits recorded{required ? " yet" : ""}.</p>}
    {editable && <details><summary>Add a permit</summary>
      <form action={action} className="form-stack" key={permits.data.length}>
        <PermitFields stages={stages} />
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? "Adding…" : "Add permit"}</Button></div>
      </form></details>}
  </Panel>;
}
