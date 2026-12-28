"use client";
import Link from "@/platform/link";
import { useActionState } from "react";
import { HardHat } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { PeoplePicker } from "@/components/people-picker";
import { DeleteDialog } from "@/components/delete-dialog";
import { removeProjectVendor, saveProjectVendor, type PurchasingState } from "@/lib/purchasing-actions";
import type { ProjectVendor } from "@/lib/purchasing";
import { useT } from "@/components/i18n-provider";

function Notice({ state }: { state: PurchasingState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

function LinkCard({ project, link, editable }: { project: number; link: ProjectVendor; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveProjectVendor.bind(null, project, link.id), {});
  const name = link.vendor?.name ?? t("Removed vendor");
  const summary = <summary><strong>{name}</strong>{link.trade && <span className="muted">{link.trade}</span>}{link.vendor && !link.vendor.active && <span className="pill">{t("Inactive")}</span>}</summary>;
  return <li><details className="tax-rate">{summary}
    {link.vendor && <p><Link href={`/admin/vendors/${link.vendor.id}`}>{t("Open {name}", { name })}</Link>{link.vendor.phone && <> · {link.vendor.phone}</>}{link.vendor.email && <> · {link.vendor.email}</>}</p>}
    {editable ? <form action={action} className="form-stack">
      <label className="field">{t("Trade on this project")}<input name="trade" maxLength={80} defaultValue={link.trade ?? ""} /></label>
      <label className="field">{t("Scope")}<textarea name="scope" rows={3} maxLength={5000} defaultValue={link.scope ?? ""} /></label>
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button>
        <DeleteDialog quiet label={t("Remove from project")} title={t("Remove {name} from this project?", { name })} description={t("Their orders and contracts stay. Only this project link is removed.")}
          action={removeProjectVendor.bind(null, project, link.id)} submitLabel={t("Remove")} /></div>
    </form> : link.scope && <p className="delivery-text">{link.scope}</p>}
  </details></li>;
}

/** Subcontractors and suppliers on a project, with their trade and scope. */
export function ProjectVendors({ project, links, vendors, editable }: { project: number; links: ProjectVendor[]; vendors: { id: number; name: string }[]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveProjectVendor.bind(null, project, null), {});
  const available = vendors.filter((vendor) => !links.some((link) => link.vendor?.id === vendor.id));
  return <Panel><div className="panel-heading"><h2><HardHat size={18} aria-hidden="true" /> {t("Subcontractors")}</h2></div>
    {links.length ? <ul className="tax-rate-list">{links.map((link) => <LinkCard key={link.id} project={project} link={link} editable={editable} />)}</ul>
      : <p className="muted">{t("No subcontractors or suppliers on this project yet.")}</p>}
    {editable && available.length > 0 && <details><summary>{t("Add a subcontractor or supplier")}</summary>
      <form action={action} className="form-stack" key={state.saved ? links.length : undefined}>
        <PeoplePicker name="vendor_ids" legend={t("Who")} options={available} hint={t("Choose one or more. They all start with the trade and scope below, and you can change each one afterwards.")} />
        <label className="field">{t("Trade on this project (optional)")}<input name="trade" maxLength={80} placeholder={t("Uses their usual trade if empty")} /></label>
        <label className="field">{t("Scope (optional)")}<textarea name="scope" rows={3} maxLength={5000} /></label>
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? t("Adding…") : t("Add to project")}</Button></div>
      </form></details>}
  </Panel>;
}
