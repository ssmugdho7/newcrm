"use client";

import { useActionState, useState } from "react";
import { Copy } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { ManagedField } from "@/components/lists/managed-field";
import { Button } from "@/components/ui";
import type { StaffMember } from "@/lib/crm";
import { listChoices } from "@/lib/managed-lists";
import { copyProject } from "@/lib/project-actions";
import type { ProjectStatusOption } from "@/lib/project-list";

const parts = { members: "Project team", milestones: "Milestones", tasks: "Tasks" } as const;
const taskParts = { checklists: "Their checklists", assignees: "Who they are assigned to", followers: "Their followers" } as const;

/** A new project like another one, as in the legacy "Copy project" window. */
export function CopyProjectForm({ project, accounts, statuses, today }: { project: { id: number; name: string; customer: number }; accounts: StaffMember[]; statuses: ProjectStatusOption[]; today: string }) {
  const t = useT();
  const [state, action, busy] = useActionState(copyProject.bind(null, project.id), {});
  const [tasks, setTasks] = useState(true);
  return <form className="form-stack" action={action} onReset={(event) => event.preventDefault()}>
    <label className="field">{t("Project name")}<input name="name" required maxLength={180} defaultValue={t("{name} (copy)", { name: project.name }).slice(0, 180)} /></label>
    <label className="field">{t("Customer account")}<select name="customer_account_id" required defaultValue={project.customer}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
    <div className="form-grid">
      <label className="field">{t("Start date")}<input type="date" name="starts_on" required defaultValue={today} /></label>
      <label className="field">{t("Deadline (optional)")}<input type="date" name="deadline_on" /></label>
      <ManagedField list="project-statuses" label={t("Project status")} name="project_status_id" first={<option value="">{t("Planning")}</option>} options={listChoices(statuses, t)} start={String(statuses.find(({ phase }) => phase === "planning")?.id ?? "")} />
    </div>
    <fieldset className="staff-picker"><legend>{t("Bring along")}</legend>
      {Object.entries(parts).map(([name, label]) => <label key={name} className="staff-option"><input type="checkbox" name={name} {...(name === "tasks" ? { checked: tasks, onChange: (event) => setTasks(event.target.checked) } : { defaultChecked: true })} /> {t(label)}</label>)}
      {tasks && Object.entries(taskParts).map(([name, label]) => <label key={name} className="staff-option sub-option"><input type="checkbox" name={name} defaultChecked /> {t(label)}</label>)}
    </fieldset>
    <p className="field-hint">{t("The description, price, tags and extra details always come along. Dates keep their distance from the start date. Tasks start as not started.")}</p>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={busy}><Copy size={16} aria-hidden="true" />{busy ? t("Copying…") : t("Copy project")}</Button></div>
  </form>;
}
