"use client";
import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { StaffCheckboxes } from "@/components/delivery/forms";
import { checkDepartmentMail, deleteDepartment, saveDepartment } from "@/lib/support-actions";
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

/** Email-to-ticket: the department's mailbox is read every five minutes when switched on. */
function MailFields({ department, idPrefix }: { department?: Department; idPrefix: string }) {
  const mail = department?.mail;
  return <details className="mail-settings" open={mail?.enabled || undefined}>
    <summary>Email to ticket {mail?.enabled ? <span className="pill">On</span> : <span className="muted">Off</span>}</summary>
    <p className="muted">Customers&apos; emails to this mailbox become tickets here, and replies to a ticket email are added to it. Mail from unknown senders is reported in the bell instead.</p>
    <label className="checkbox-row" htmlFor={`${idPrefix}-mail`}><input id={`${idPrefix}-mail`} type="checkbox" name="mail_enabled" defaultChecked={mail?.enabled} /> Check this mailbox every five minutes</label>
    <div className="form-grid">
      <label className="field">Mail server (IMAP)<input name="imap_host" maxLength={255} defaultValue={mail?.host ?? ""} placeholder="mail.example.com" autoComplete="off" /></label>
      <label className="field">Port<input name="imap_port" type="number" inputMode="numeric" min={1} max={65535} defaultValue={mail?.port ?? ""} placeholder="993" /></label>
      <label className="field">Security<select name="imap_encryption" defaultValue={mail?.encryption ?? "ssl"}>
        <option value="ssl">SSL/TLS (usually port 993)</option><option value="starttls">STARTTLS (usually port 143)</option><option value="none">None</option>
      </select></label>
      <label className="field">Folder<input name="imap_folder" maxLength={120} defaultValue={mail?.folder ?? ""} placeholder="INBOX" /></label>
      <label className="field">User name<input name="imap_username" maxLength={254} defaultValue={mail?.username ?? ""} placeholder="support@example.com" autoComplete="off" /></label>
      <label className="field">Password<input name="imap_password" type="password" maxLength={255} autoComplete="new-password"
        placeholder={mail?.password_set ? "Saved. Leave blank to keep it." : ""} aria-describedby={`${idPrefix}-password-help`} /></label>
    </div>
    <p className="muted" id={`${idPrefix}-password-help`}>The password is stored encrypted and is never shown again.</p>
    <label className="checkbox-row" htmlFor={`${idPrefix}-delete-mail`}><input id={`${idPrefix}-delete-mail`} type="checkbox" name="imap_delete_after_import" defaultChecked={mail?.delete_after_import} /> Delete emails from the mailbox once imported (otherwise they are marked read)</label>
    {mail?.password_set && <label className="checkbox-row" htmlFor={`${idPrefix}-clear-password`}><input id={`${idPrefix}-clear-password`} type="checkbox" name="imap_password_clear" /> Remove the saved password</label>}
    {mail?.checked_at && <p className={mail.error ? "notice error" : "muted"}>{mail.error ? `Last check failed: ${mail.error}` : `Last checked ${new Date(mail.checked_at).toLocaleString()}.`}</p>}
  </details>;
}

function CheckMail({ id }: { id: number }) {
  const [state, action, pending] = useActionState(checkDepartmentMail.bind(null, id), {});
  return <form action={action} className="form-stack">
    <Notice state={state} />
    <div><Button disabled={pending}>{pending ? "Checking…" : "Check mail now"}</Button></div>
  </form>;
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
      {department.mail !== undefined && department.mail !== null && <MailFields department={department} idPrefix={`department-${department.id}`} />}
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? "Saving…" : "Save department"}</Button>
        <DeleteDialog quiet label="Delete department" title={`Delete ${department.name}?`}
          description="Its tickets stay, with no department. Members are no longer notified about them." action={deleteDepartment.bind(null, department.id)} /></div>
    </form>
    {department.mail?.password_set && department.mail.host && <CheckMail id={department.id} />}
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
        <MailFields idPrefix="department-new" />
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? "Adding…" : "Add department"}</Button></div>
      </form>
    </Panel>}
  </div>;
}
