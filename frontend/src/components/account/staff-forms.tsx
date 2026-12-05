"use client";
import { useActionState, useState, useTransition } from "react";
import { Mail, Send, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "../ui";
import { FieldError } from "./password-forms";
import { initials } from "@/lib/crm";
import { inviteStaff, resendInvite, resetStaffTwoFactor, updateStaff, type AccountState } from "@/lib/account-actions";
import { DeleteDialog } from "../delete-dialog";

export type PermissionItem = { key: string; label: string; description: string };
export type StaffMember = { id: number; name: string; email: string | null; role: "admin" | "staff"; active: boolean; permissions: string[]; two_factor_enabled?: boolean };

function AccessFields({ catalog, role, setRole, granted, idPrefix }: { catalog: PermissionItem[]; role: string; setRole: (role: "admin" | "staff") => void; granted: string[]; idPrefix: string }) {
  return <>
    <fieldset className="role-choice">
      <legend>Role</legend>
      <label className={role === "staff" ? "selected" : ""}><input type="radio" name="role" value="staff" checked={role === "staff"} onChange={() => setRole("staff")} />
        <span><strong>Staff</strong><small>Only the features you grant below</small></span></label>
      <label className={role === "admin" ? "selected" : ""}><input type="radio" name="role" value="admin" checked={role === "admin"} onChange={() => setRole("admin")} />
        <span><strong>Administrator</strong><small>Everything, including staff and settings</small></span></label>
    </fieldset>
    <fieldset className="permission-grid" disabled={role === "admin"}>
      <legend>{role === "admin" ? "Administrators can use every feature" : "Feature access"}</legend>
      {catalog.map((item) => <label key={item.key} className="permission-option" htmlFor={`${idPrefix}-${item.key}`}>
        <input id={`${idPrefix}-${item.key}`} type="checkbox" name="permissions" value={item.key} defaultChecked={role === "admin" || granted.includes(item.key)} key={role} />
        <span><strong>{item.label}</strong><small>{item.description}</small></span>
      </label>)}
    </fieldset>
  </>;
}

export function InviteStaffForm({ catalog }: { catalog: PermissionItem[] }) {
  const [state, action, pending] = useActionState(inviteStaff, {});
  const [role, setRole] = useState<"admin" | "staff">("staff");
  const [formKey, setFormKey] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  return <details className="panel invite-panel" open={Boolean(state.fields) || undefined}>
    <summary><span className="metric-icon blue"><UserPlus size={18} aria-hidden="true" /></span><span><strong>Invite a staff member</strong><small>They&apos;ll get an email to choose their own password.</small></span></summary>
    <form key={formKey} action={action} className="form-stack invite-form">
      <div className="form-grid">
        <label className="field">Full name<input name="name" required maxLength={120} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(state.fields?.name) || undefined} /><FieldError state={state} name="name" /></label>
        <label className="field">Work email<input name="email" type="email" required maxLength={254} autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(state.fields?.email) || undefined} /><FieldError state={state} name="email" /></label>
      </div>
      <AccessFields catalog={catalog} role={role} setRole={setRole} granted={[]} idPrefix="invite" />
      {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      <div className="form-actions">
        <Button type="submit" variant="primary" disabled={pending} aria-busy={pending}><Send size={16} aria-hidden="true" />{pending ? "Sending…" : "Send invite"}</Button>
        {state.saved && <Button type="button" onClick={() => { setFormKey(formKey + 1); setRole("staff"); setName(""); setEmail(""); }}>Invite someone else</Button>}
      </div>
    </form>
  </details>;
}

export function StaffMemberCard({ member, catalog, isSelf }: { member: StaffMember; catalog: PermissionItem[]; isSelf: boolean }) {
  const [state, action, pending] = useActionState(updateStaff.bind(null, member.id), {});
  const [role, setRole] = useState(member.role);
  const [mail, setMail] = useState<AccountState>({});
  const [sending, startSending] = useTransition();
  const granted = member.role === "admin" ? catalog.map((item) => item.key) : member.permissions;
  return <details className={`panel staff-card${member.active ? "" : " inactive"}`}>
    <summary>
      <span className={`avatar tone-${member.id % 5}`} aria-hidden="true">{initials(member.name)}</span>
      <span className="staff-identity"><strong>{member.name}{isSelf && <em> (you)</em>}</strong><small>{member.email ?? "No email yet"}</small></span>
      <span className="staff-badges">
        <span className={`pill ${member.role === "admin" ? "pill-in_progress" : "pill-planning"}`}>{member.role === "admin" ? <><ShieldCheck size={13} aria-hidden="true" /> Administrator</> : `Staff · ${member.permissions.length} of ${catalog.length} features`}</span>
        {member.two_factor_enabled && <span className="pill pill-completed">Two-step on</span>}
        {!member.active && <span className="pill pill-closed">Deactivated</span>}
      </span>
    </summary>
    <form action={action} className="form-stack staff-form">
      {member.email === null && <label className="field">Work email<input name="email" type="email" maxLength={254} autoComplete="off" aria-invalid={Boolean(state.fields?.email) || undefined} aria-describedby={`member-${member.id}-email-help`} />
        <small id={`member-${member.id}-email-help`}>This account came from the old CRM without a usable email. Add one so they can sign in, then send a password link.</small><FieldError state={state} name="email" /></label>}
      <AccessFields catalog={catalog} role={role} setRole={setRole} granted={granted} idPrefix={`member-${member.id}`} />
      <label className="switch-row">
        <input type="checkbox" role="switch" name="active" defaultChecked={member.active} disabled={isSelf} />
        <span><strong>Account active</strong><small>{isSelf ? "You can't deactivate your own account." : "Deactivating signs them out everywhere and blocks sign-in."}</small></span>
      </label>
      {isSelf && <input type="hidden" name="active" value="on" />}
      {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      {mail.message && <p className={`notice ${mail.saved ? "success" : "error"}`} role="status">{mail.message}</p>}
      <div className="form-actions">
        <Button type="submit" variant="primary" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : "Save changes"}</Button>
        {member.active && member.email && <Button type="button" disabled={sending} onClick={() => startSending(async () => setMail(await resendInvite(member.id)))}><Mail size={16} aria-hidden="true" />{sending ? "Sending…" : "Send password link"}</Button>}
      </div>
      {member.two_factor_enabled && !isSelf && <DeleteDialog quiet label="Reset two-step sign-in" title={`Reset two-step sign-in for ${member.name}?`}
        description="Use this when they lost their phone and recovery codes. They are signed out everywhere and sign in with only their password until they set it up again."
        submitLabel="Reset" action={resetStaffTwoFactor.bind(null, member.id)} />}
    </form>
  </details>;
}
