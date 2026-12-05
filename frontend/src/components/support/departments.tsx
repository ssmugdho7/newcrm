"use client";
import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { StaffCheckboxes } from "@/components/delivery/forms";
import { deleteDepartment, saveDepartment } from "@/lib/support-actions";
import type { StaffMember } from "@/lib/crm";
import type { Department, TicketActionState } from "@/lib/support";

function Notice({ state }: { state: TicketActionState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

function Fields({ department, staff, idPrefix }: { department?: Department; staff: StaffMember[]; idPrefix: string }) {
  return <>
    <div className="form-grid">
      <label className="field">Name<input name="name" required maxLength={80} defaultValue={department?.name} placeholder="Roofing" /></label>
      <label className="field">Email (optional)<input name="email" type="email" maxLength={254} defaultValue={department?.email ?? ""} placeholder="roofing@example.com" /></label>
    </div>
    <label className="checkbox-row" htmlFor={`${idPrefix}-hidden`}><input id={`${idPrefix}-hidden`} type="checkbox" name="hidden_from_customers" defaultChecked={department?.hidden_from_customers} /> Hide from customers (staff can still file tickets here)</label>
    <StaffCheckboxes name="member_ids" legend="Members (they see and work this department's tickets)" options={staff} selected={department?.members.map(({ id }) => id) ?? []} />
  </>;
}

function DepartmentCard({ department, staff, editable }: { department: Department; staff: StaffMember[]; editable: boolean }) {
  const [state, action, pending] = useActionState(saveDepartment.bind(null, department.id), {});
  const summary = <summary><strong>{department.name}</strong>
    <span className="muted">{department.members.length} {department.members.length === 1 ? "member" : "members"} · {department.tickets_count} {department.tickets_count === 1 ? "ticket" : "tickets"}</span>
    {department.hidden_from_customers && <span className="pill">Hidden from customers</span>}</summary>;
  if (!editable) return <li><details className="tax-rate">{summary}<p>{department.members.map((member) => member.name).join(", ") || "No members yet."}</p></details></li>;
  return <li><details className="tax-rate">{summary}
    <form action={action} className="form-stack">
      <Fields department={department} staff={staff} idPrefix={`department-${department.id}`} />
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? "Saving…" : "Save department"}</Button>
        <DeleteDialog quiet label="Delete department" title={`Delete ${department.name}?`}
          description="Its tickets stay, with no department. Members are no longer notified about them." action={deleteDepartment.bind(null, department.id)} /></div>
    </form>
  </details></li>;
}

export function DepartmentsPanel({ departments, staff, editable }: { departments: Department[]; staff: StaffMember[]; editable: boolean }) {
  const [state, action, pending] = useActionState(saveDepartment.bind(null, null), {});
  return <div className="sales-settings-stack">
    <Panel className="sales-settings">
      <h2>Departments</h2>
      {departments.length ? <ul className="tax-rate-list">{departments.map((department) => <DepartmentCard key={department.id} department={department} staff={staff} editable={editable} />)}</ul>
        : <p className="muted">No departments yet.</p>}
    </Panel>
    {editable && <Panel className="sales-settings">
      <h2><Plus size={17} aria-hidden="true" /> Add a department</h2>
      <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
        <Fields staff={staff} idPrefix="department-new" />
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? "Adding…" : "Add department"}</Button></div>
      </form>
    </Panel>}
  </div>;
}
