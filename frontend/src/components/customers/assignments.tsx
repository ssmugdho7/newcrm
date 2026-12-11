"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button, Panel } from "@/components/ui";
import { StaffCheckboxes } from "@/components/delivery/forms";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteGroup, saveAssignments, saveGroup, type GroupState } from "@/lib/customer-group-actions";
import type { StaffMember } from "@/lib/crm";

export type CustomerGroup = { id: number; name: string; customers_count?: number };

function Notice({ state }: { state: GroupState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

/** Account managers and groups on the customer page. */
export function CustomerAssignments({ customer, managers, groups, staff, allGroups }: {
  customer: number; managers: StaffMember[]; groups: CustomerGroup[]; staff: StaffMember[]; allGroups: CustomerGroup[];
}) {
  const [state, action, busy] = useActionState(saveAssignments.bind(null, customer), {});
  // A manager who is no longer an active staff member still shows, so saving doesn't drop them by surprise.
  const people = [...staff, ...managers.filter((manager) => !staff.some((member) => member.id === manager.id))];
  return <Panel>
    <div className="panel-heading"><div><h2>Account managers and groups</h2>
      <p>{managers.length ? `Managed by ${managers.map(({ name }) => name).join(", ")}.` : "No account manager yet."}{groups.length ? ` Groups: ${groups.map(({ name }) => name).join(", ")}.` : ""}</p></div></div>
    <details><summary>Change account managers and groups</summary>
      <form action={action} className="form-stack">
        <StaffCheckboxes name="manager_ids" legend="Account managers" options={people} selected={managers.map(({ id }) => id)} />
        <fieldset className="staff-picker"><legend>Groups</legend>
          {allGroups.length ? <div className="staff-options">{allGroups.map((group) => <label className="staff-option" key={group.id}>
            <input type="checkbox" name="group_ids" value={group.id} defaultChecked={groups.some(({ id }) => id === group.id)} /> {group.name}
          </label>)}</div> : <p>No groups yet. <Link href="/admin/customers/groups">Add groups</Link> to sort customers.</p>}
        </fieldset>
        <Notice state={state} />
        <div><Button variant="primary" disabled={busy}>{busy ? "Saving…" : "Save account managers and groups"}</Button></div>
      </form>
    </details>
  </Panel>;
}

export function NewGroupForm() {
  const [state, action, busy] = useActionState(saveGroup.bind(null, null), {});
  return <form action={action} className="form-stack">
    <label className="field">New group name<input name="name" required maxLength={100} placeholder="Repeat customers" /></label>
    <Notice state={state} />
    <div><Button variant="primary" disabled={busy}>{busy ? "Adding…" : "Add group"}</Button></div>
  </form>;
}

export function GroupRow({ group }: { group: CustomerGroup }) {
  const [state, action, busy] = useActionState(saveGroup.bind(null, group.id), {});
  return <li><details className="tax-rate">
    <summary><strong>{group.name}</strong><span className="muted"><Link href={`/admin/customers?group=${group.id}`}>{group.customers_count === 1 ? "1 customer" : `${group.customers_count ?? 0} customers`}</Link></span></summary>
    <form action={action} className="form-stack" key={group.name}>
      <label className="field">Group name<input name="name" required maxLength={100} defaultValue={group.name} /></label>
      <Notice state={state} />
      <div className="form-actions"><Button disabled={busy}>{busy ? "Saving…" : "Rename group"}</Button>
        <DeleteDialog quiet label="Delete group" title={`Delete the ${group.name} group?`} description="Its customers stay. They just leave this group."
          action={deleteGroup.bind(null, group.id)} /></div>
    </form>
  </details></li>;
}
