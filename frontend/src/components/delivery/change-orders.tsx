"use client";
import { useActionState } from "react";
import { FilePenLine } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changeOrderAction, deleteChangeOrder, saveChangeOrder, type DeliveryState } from "@/lib/delivery-actions";
import type { ChangeOrder, ChangeOrders as Orders } from "@/lib/delivery";

const money = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const statusTone = { draft: "pill-draft", approved: "pill-completed", void: "pill-lost" } as const;
const statusLabel = { draft: "Draft", approved: "Approved", void: "Void" } as const;

function Notice({ state }: { state: DeliveryState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

function OrderFields({ order }: { order?: ChangeOrder }) {
  return <>
    <label className="field">What changes<input name="title" required maxLength={180} defaultValue={order?.title} placeholder="Add a skylight over the kitchen" /></label>
    <div className="form-grid">
      <label className="field">Amount (dollars, negative for a credit)<input name="amount" required inputMode="decimal" defaultValue={order ? (order.amount_cents / 100).toFixed(2) : ""} placeholder="1250.00" /></label>
      <label className="field">Schedule change in days (optional)<input name="schedule_days" type="number" min={-365} max={365} defaultValue={order?.schedule_days ?? ""} /></label>
    </div>
    <label className="field">Details (optional)<textarea name="description" rows={3} maxLength={10000} defaultValue={order?.description ?? ""} /></label>
  </>;
}

function OrderCard({ project, order, editable }: { project: number; order: ChangeOrder; editable: boolean }) {
  const [saveState, save, saving] = useActionState(saveChangeOrder.bind(null, project, order.id, order.revision), {});
  const [moveState, move, moving] = useActionState(changeOrderAction.bind(null, project, order.id, order.revision), {});
  return <li><details className="tax-rate">
    <summary><strong>{order.label}</strong> {order.title}<span className="muted">{money(order.amount_cents)}</span><span className={`pill ${statusTone[order.status]}`}>{statusLabel[order.status]}</span></summary>
    {order.status === "approved" && <p className="muted">Approved{order.approved_by ? ` by ${order.approved_by}` : ""}{order.approved_at ? ` on ${new Date(order.approved_at).toLocaleDateString("en-US", { timeZone: "America/New_York" })}` : ""} · Reference: {order.approval_reference}</p>}
    {order.schedule_days ? <p className="muted">Schedule: {order.schedule_days > 0 ? "+" : ""}{order.schedule_days} days</p> : null}
    {order.status !== "draft" && order.description && <p className="delivery-text">{order.description}</p>}
    {editable && order.status === "draft" && <form action={save} className="form-stack" key={order.revision}>
      <OrderFields order={order} />
      <Notice state={saveState} />
      <div className="form-actions"><Button disabled={saving}>{saving ? "Saving…" : "Save draft"}</Button>
        <DeleteDialog quiet label="Delete draft" title={`Delete ${order.label}?`} description="Drafts can be deleted. Approved and void change orders stay on the record."
          action={deleteChangeOrder.bind(null, project, order.id)} /></div>
    </form>}
    {editable && order.status === "draft" && <form action={move} className="form-stack">
      <input type="hidden" name="action" value="approve" />
      <label className="field">Customer&apos;s approval reference<input name="approval_reference" required maxLength={120} placeholder="Signed copy 12/10, email from Dana…" /></label>
      <div><Button variant="primary" disabled={moving}>{moving ? "Approving…" : "Approve change order"}</Button></div>
    </form>}
    {editable && order.status === "approved" && <form action={move}><input type="hidden" name="action" value="void" />
      <Button disabled={moving}>{moving ? "Voiding…" : "Void change order"}</Button></form>}
    <Notice state={moveState} />
  </details></li>;
}

/** Change orders on a project: drafts, customer-approved changes and their running total. */
export function ProjectChangeOrders({ project, orders, editable }: { project: number; orders: Orders; editable: boolean }) {
  const [state, action, pending] = useActionState(saveChangeOrder.bind(null, project, null, null), {});
  const { approved_cents: approved, approved_days: days, draft_count: drafts } = orders.meta;
  return <Panel className="field-panel" aria-labelledby="change-orders-heading"><div className="panel-heading"><h2 id="change-orders-heading"><FilePenLine size={18} aria-hidden="true" /> Change orders</h2>
    <a className={buttonClass({ size: "compact" })} href={`/project-closeout/${project}`} download>Closeout PDF</a></div>
    {orders.data.length > 0 && <p className="muted">Approved changes: <strong>{money(approved)}</strong>{days ? `, ${days > 0 ? "+" : ""}${days} days` : ""}{drafts ? ` · ${drafts} draft${drafts > 1 ? "s" : ""} waiting for approval` : ""}</p>}
    {orders.data.length ? <ul className="tax-rate-list">{orders.data.map((order) => <OrderCard key={order.id} project={project} order={order} editable={editable} />)}</ul>
      : <p className="muted">No change orders on this project.</p>}
    {editable && <details><summary>Draft a change order</summary>
      <form action={action} className="form-stack" key={orders.data.length}>
        <OrderFields />
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save draft"}</Button></div>
      </form></details>}
  </Panel>;
}
