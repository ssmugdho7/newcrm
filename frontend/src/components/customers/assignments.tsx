"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button, Panel } from "@/components/ui";
import { StaffCheckboxes } from "@/components/delivery/forms";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteGroup, saveAssignments, saveGroup, type GroupState } from "@/lib/customer-group-actions";
import type { StaffMember } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";

export type CustomerGroup = { id: number; name: string; customers_count?: number };

function Notice({ state }: { state: GroupState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

/** Account managers and groups on the customer page. */
export function CustomerAssignments({ customer, managers, groups, staff, allGroups }: {
  customer: number; managers: StaffMember[]; groups: CustomerGroup[]; staff: StaffMember[]; allGroups: CustomerGroup[];
}) {
  const t = useT();
  const [state, action, busy] = useActionState(saveAssignments.bind(null, customer), {});
  // A manager who is no longer an active staff member still shows, so saving doesn't drop them by surprise.
  const people = [...staff, ...managers.filter((manager) => !staff.some((member) => member.id === manager.id))];
  return <Panel>
    <div className="panel-heading"><div><h2>{t("Account managers and groups")}</h2>
      <p>{managers.length ? t("Managed by {managers}.", { managers: managers.map(({ name }) => name).join(", ") }) : t("No account manager yet.")}{groups.length ? ` ${t("Groups: {groups}.", { groups: groups.map(({ name }) => name).join(", ") })}` : ""}</p></div></div>
    <details><summary>{t("Change account managers and groups")}</summary>
      <form action={action} className="form-stack">
        <StaffCheckboxes name="manager_ids" legend={t("Account managers")} options={people} selected={managers.map(({ id }) => id)} />
        <fieldset className="staff-picker"><legend>{t("Groups")}</legend>
          {allGroups.length ? <div className="staff-options">{allGroups.map((group) => <label className="staff-option" key={group.id}>
            <input type="checkbox" name="group_ids" value={group.id} defaultChecked={groups.some(({ id }) => id === group.id)} /> {group.name}
          </label>)}</div> : <p>{t("No groups yet.")} <Link href="/admin/customers/groups">{t("Add groups")}</Link> {t("to sort customers.")}</p>}
        </fieldset>
        <Notice state={state} />
        <div><Button variant="primary" disabled={busy}>{busy ? t("Saving…") : t("Save account managers and groups")}</Button></div>
      </form>
    </details>
  </Panel>;
}

export function NewGroupForm() {
  const t = useT();
  const [state, action, busy] = useActionState(saveGroup.bind(null, null), {});
  return <form action={action} className="form-stack">
    <label className="field">{t("New group name")}<input name="name" required maxLength={100} placeholder={t("Repeat customers")} /></label>
    <Notice state={state} />
    <div><Button variant="primary" disabled={busy}>{busy ? t("Adding…") : t("Add group")}</Button></div>
  </form>;
}

export function GroupRow({ group }: { group: CustomerGroup }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveGroup.bind(null, group.id), {});
  return <li><details className="tax-rate">
    <summary><strong>{group.name}</strong><span className="muted"><Link href={`/admin/customers?group=${group.id}`}>{group.customers_count === 1 ? t("1 customer") : t("{customers_count} customers", { customers_count: group.customers_count ?? 0 })}</Link></span></summary>
    <form action={action} className="form-stack" key={group.name}>
      <label className="field">{t("Group name")}<input name="name" required maxLength={100} defaultValue={group.name} /></label>
      <Notice state={state} />
      <div className="form-actions"><Button disabled={busy}>{busy ? t("Saving…") : t("Rename group")}</Button>
        <DeleteDialog quiet label={t("Delete group")} title={t("Delete the {name} group?", { name: group.name })} description={t("Its customers stay. They just leave this group.")}
          action={deleteGroup.bind(null, group.id)} /></div>
    </form>
  </details></li>;
}
