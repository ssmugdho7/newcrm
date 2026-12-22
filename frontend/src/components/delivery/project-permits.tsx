"use client";
import { useActionState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deletePermit, savePermit, type DeliveryState } from "@/lib/delivery-actions";
import type { PermitStage, ProjectPermit, ProjectPermits as Permits } from "@/lib/delivery";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

function Notice({ state }: { state: DeliveryState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

const stageTone: Record<PermitStage, string> = { planned: "pill-draft", plan_review: "pill-draft", issued: "pill-published", rough: "pill-published", final_passed: "pill-completed" };
const day = (value: string | null, t: T) => value ? new Intl.DateTimeFormat(intlLocale(t.locale), { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`)) : null;

function PermitFields({ permit, stages }: { permit?: ProjectPermit; stages: Record<PermitStage, string> }) {
  const t = useT();
  return <>
    <div className="form-grid">
      <label className="field">{t("Permit type")}<input name="permit_type" required maxLength={100} defaultValue={permit?.permit_type} placeholder={t("Roofing, electrical…")} /></label>
      <label className="field">{t("Stage")}<select name="stage" defaultValue={permit?.stage ?? "planned"}>
        {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
      <label className="field">{t("Permit number (optional)")}<input name="permit_number" maxLength={100} defaultValue={permit?.permit_number ?? ""} /></label>
      <label className="field">{t("City or county (optional)")}<input name="jurisdiction" maxLength={191} defaultValue={permit?.jurisdiction ?? ""} /></label>
      <label className="field">{t("Applied")}<input type="date" name="applied_on" defaultValue={permit?.applied_on ?? ""} /></label>
      <label className="field">{t("Issued")}<input type="date" name="issued_on" defaultValue={permit?.issued_on ?? ""} /></label>
      <label className="field">{t("Expires")}<input type="date" name="expires_on" defaultValue={permit?.expires_on ?? ""} /></label>
      <label className="field">{t("Final inspection passed on")}<input type="date" name="final_passed_on" defaultValue={permit?.final_passed_on ?? ""} /></label>
    </div>
    <small className="field-hint">{t("The pass date is kept only when the stage is Final inspection passed. Left empty, it's today.")}</small>
    <label className="field">{t("Notes (optional)")}<textarea name="notes" rows={2} maxLength={5000} defaultValue={permit?.notes ?? ""} placeholder={t("Inspector, phone, what they asked for…")} /></label>
  </>;
}

function PermitCard({ project, permit, stages, editable }: { project: number; permit: ProjectPermit; stages: Record<PermitStage, string>; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePermit.bind(null, project, permit.id, permit.revision), {});
  const facts = [permit.permit_number && t("No. {permit_number}", { permit_number: permit.permit_number }), permit.jurisdiction, permit.issued_on && t("Issued {date}", { date: day(permit.issued_on, t) ?? "" }),
    permit.expires_on && t("Expires {date}", { date: day(permit.expires_on, t) ?? "" }), permit.final_passed_on && t("Passed {date}", { date: day(permit.final_passed_on, t) ?? "" })].filter(Boolean).join(" · ");
  return <li><details className="tax-rate">
    <summary><strong>{permit.permit_type}</strong><span className={`pill ${stageTone[permit.stage]}`}>{t(permit.stage_label)}</span></summary>
    {facts && <p className="muted">{facts}</p>}
    {editable ? <form action={action} className="form-stack" key={permit.revision}>
      <PermitFields permit={permit} stages={stages} />
      <Notice state={state} />
      <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save permit")}</Button>
        <DeleteDialog quiet label={t("Remove permit")} title={t("Remove the {permit_type} permit?", { permit_type: permit.permit_type })} description={t("It's deleted from this project. If the project needs a permit, it still can't be finished without one.")}
          action={deletePermit.bind(null, project, permit.id)} submitLabel={t("Remove")} /></div>
    </form> : permit.notes && <p className="delivery-text">{permit.notes}</p>}
  </details></li>;
}

/** Permits and inspections on a project, and whether the final inspection gate lets it finish. */
export function ProjectPermits({ project, permits, editable }: { project: number; permits: Permits; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePermit.bind(null, project, null, null), {});
  const { permit_required: required, can_finish: canFinish, stages } = permits.meta;
  return <Panel className="field-panel" aria-labelledby="permits-heading"><div className="panel-heading"><h2 id="permits-heading"><ClipboardCheck size={18} aria-hidden="true" /> {t("Permits and inspections")}</h2></div>
    {required && <p className={canFinish ? "notice success" : "notice"} role="status">{canFinish
      ? t("Every permit has passed final inspection. The project can be finished.")
      : t("This project needs a permit. It can't be finished until each permit is recorded as Final inspection passed.")}</p>}
    {permits.data.length ? <ul className="tax-rate-list">{permits.data.map((permit) => <PermitCard key={permit.id} project={project} permit={permit} stages={stages} editable={editable} />)}</ul>
      : <p className="muted">{required ? t("No permits recorded yet.") : t("No permits recorded.")}</p>}
    {editable && <details><summary>{t("Add a permit")}</summary>
      <form action={action} className="form-stack" key={permits.data.length}>
        <PermitFields stages={stages} />
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? t("Adding…") : t("Add permit")}</Button></div>
      </form></details>}
  </Panel>;
}
