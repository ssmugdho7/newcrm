"use client";

import { useActionState } from "react";
import { Lock } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import type { SalesDocument, SalesOptions } from "@/lib/sales";
import { saveOfficeDetails } from "@/lib/sales-actions";
import { useT } from "@/components/i18n-provider";

/** What only the office sees, which can change even once the document is accepted, invoiced or void. */
export function OfficeDetails({ document, options }: { document: SalesDocument; options: SalesOptions }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveOfficeDetails.bind(null, document.id), {});
  const withCurrent = (list: { id: number; name: string }[], current?: { id: number; name: string } | null) => current && !list.some(({ id }) => id === current.id) ? [current, ...list] : list;
  return <Panel className="work-panel no-print"><header className="work-heading"><Lock size={17} aria-hidden="true" /><h2>{t("For the office")}</h2></header>
    <form action={action} className="form-stack" key={`${document.project?.id}-${document.sale_agent?.id}-${document.admin_note}`}>
      <div className="form-grid">
        <label className="field">{t("Project")}<select name="project" defaultValue={document.project?.id ?? ""}><option value="">{t("No project")}</option>{withCurrent(options.projects, document.project).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="field">{t("Sale agent")}<select name="sale_agent" defaultValue={document.sale_agent?.id ?? ""}><option value="">{t("Nobody")}</option>{withCurrent(options.team, document.sale_agent).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      </div>
      <label className="field">{t("Admin note")}<textarea name="admin_note" rows={3} maxLength={5000} defaultValue={document.admin_note ?? ""} placeholder={t("Only staff can see this")} /></label>
      {state.message && <p className={state.saved ? "field-hint" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      <div className="form-actions"><Button disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button></div>
    </form>
  </Panel>;
}
