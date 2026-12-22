"use client";
import { useActionState } from "react";
import { FilePenLine } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changeOrderAction, deleteChangeOrder, saveChangeOrder, type DeliveryState } from "@/lib/delivery-actions";
import type { ChangeOrder, ChangeOrders as Orders } from "@/lib/delivery";
import { useT } from "@/components/i18n-provider";
import { intlLocale } from "@/lib/i18n";

const money = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const statusTone = { draft: "pill-draft", approved: "pill-completed", void: "pill-lost" } as const;
const statusLabel = { draft: "Draft", approved: "Approved", void: "Void" } as const;

function Notice({ state }: { state: DeliveryState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

function OrderFields({ order }: { order?: ChangeOrder }) {
  const t = useT();
  return <>
    <label className="field">{t("What changes")}<input name="title" required maxLength={180} defaultValue={order?.title} placeholder={t("Add a skylight over the kitchen")} /></label>
    <div className="form-grid">
      <label className="field">{t("Amount (dollars, negative for a credit)")}<input name="amount" required inputMode="decimal" defaultValue={order ? (order.amount_cents / 100).toFixed(2) : ""} placeholder="1250.00" /></label>
      <label className="field">{t("Schedule change in days (optional)")}<input name="schedule_days" type="number" min={-365} max={365} defaultValue={order?.schedule_days ?? ""} /></label>
    </div>
    <label className="field">{t("Details (optional)")}<textarea name="description" rows={3} maxLength={10000} defaultValue={order?.description ?? ""} /></label>
  </>;
}

function OrderCard({ project, order, editable }: { project: number; order: ChangeOrder; editable: boolean }) {
  const t = useT();
  const [saveState, save, saving] = useActionState(saveChangeOrder.bind(null, project, order.id, order.revision), {});
  const [moveState, move, moving] = useActionState(changeOrderAction.bind(null, project, order.id, order.revision), {});
  return <li><details className="tax-rate">
    <summary><strong>{t(order.label)}</strong> {order.title}<span className="muted">{money(order.amount_cents)}</span><span className={`pill ${statusTone[order.status]}`}>{t(statusLabel[order.status])}</span></summary>
    {order.status === "approved" && <p className="muted">{t("Approved")}{order.approved_by ? ` ${t("by {name}", { name: order.approved_by })}` : ""}{order.approved_at ? ` ${t("on {date}", { date: new Date(order.approved_at).toLocaleDateString(intlLocale(t.locale), { timeZone: "America/New_York" }) })}` : ""} · {t("Reference:")} {order.approval_reference}</p>}
    {order.schedule_days ? <p className="muted">{order.schedule_days > 0 ? t("Schedule: +{schedule_days} days", { schedule_days: order.schedule_days }) : t("Schedule: {schedule_days} days", { schedule_days: order.schedule_days })}</p> : null}
    {order.status !== "draft" && order.description && <p className="delivery-text">{order.description}</p>}
    {editable && order.status === "draft" && <form action={save} className="form-stack" key={order.revision}>
      <OrderFields order={order} />
      <Notice state={saveState} />
      <div className="form-actions"><Button disabled={saving}>{saving ? t("Saving…") : t("Save draft")}</Button>
        <DeleteDialog quiet label={t("Delete draft")} title={t("Delete {label}?", { label: t(order.label) })} description={t("Drafts can be deleted. Approved and void change orders stay on the record.")}
          action={deleteChangeOrder.bind(null, project, order.id)} /></div>
    </form>}
    {editable && order.status === "draft" && <form action={move} className="form-stack">
      <input type="hidden" name="action" value="approve" />
      <label className="field">{t("Customer's approval reference")}<input name="approval_reference" required maxLength={120} placeholder={t("Signed copy 12/10, email from Dana…")} /></label>
      <div><Button variant="primary" disabled={moving}>{moving ? t("Approving…") : t("Approve change order")}</Button></div>
    </form>}
    {editable && order.status === "approved" && <form action={move}><input type="hidden" name="action" value="void" />
      <Button disabled={moving}>{moving ? t("Voiding…") : t("Void change order")}</Button></form>}
    <Notice state={moveState} />
  </details></li>;
}

/** Change orders on a project: drafts, customer-approved changes and their running total. */
export function ProjectChangeOrders({ project, orders, editable }: { project: number; orders: Orders; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveChangeOrder.bind(null, project, null, null), {});
  const { approved_cents: approved, approved_days: days, draft_count: drafts } = orders.meta;
  return <Panel className="field-panel" aria-labelledby="change-orders-heading"><div className="panel-heading"><h2 id="change-orders-heading"><FilePenLine size={18} aria-hidden="true" /> {t("Change orders")}</h2>
    <a className={buttonClass({ size: "compact" })} href={`/project-closeout/${project}`} download>{t("Closeout PDF")}</a></div>
    {orders.data.length > 0 && <p className="muted">{t("Approved changes:")} <strong>{money(approved)}</strong>{days ? days > 0 ? `, ${t("+{days} days", { days })}` : t(", {days} days", { days }) : ""}{drafts ? ` · ${drafts > 1 ? t("{drafts} drafts waiting for approval", { drafts }) : t("{drafts} draft waiting for approval", { drafts })}` : ""}</p>}
    {orders.data.length ? <ul className="tax-rate-list">{orders.data.map((order) => <OrderCard key={order.id} project={project} order={order} editable={editable} />)}</ul>
      : <p className="muted">{t("No change orders on this project.")}</p>}
    {editable && <details><summary>{t("Draft a change order")}</summary>
      <form action={action} className="form-stack" key={orders.data.length}>
        <OrderFields />
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save draft")}</Button></div>
      </form></details>}
  </Panel>;
}
