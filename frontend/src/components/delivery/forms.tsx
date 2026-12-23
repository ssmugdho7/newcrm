"use client";

import { useActionState, useId } from "react";
import type { StaffMember } from "@/lib/crm";
import { projectStatuses, repeatUnits, taskStatuses, type Project, type Task } from "@/lib/delivery";
import { saveProject, saveTask, setTaskStatus, type DeliveryState } from "@/lib/delivery-actions";
import { PeoplePicker } from "@/components/people-picker";
import { Button } from "@/components/ui";
import { useT } from "@/components/i18n-provider";

function Options({ options }: { options: Record<string, string> }) {
  const t = useT();
  return Object.entries(options).map(([value, label]) => <option value={value} key={value}>{t(label)}</option>);
}

function Feedback({ state }: { state: DeliveryState }) {
  const t = useT();
  return <>{state.message && <div className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>
    {t(state.message)}
    {state.fields && <ul>{Object.values(state.fields).flat().map((error, index) => <li key={index}>{error}</li>)}</ul>}
  </div>}</>;
}

/** The record a new project or task is made from. */
export type LinkedRecord = { field: "agreement_id" | "sales_document_id" | "customer_account_id"; id: number };
/** Details a new project takes from the contract, proposal or estimate it is made from. */
export type ProjectSource = LinkedRecord & { customer: number; title: string; description?: string | null; starts_on?: string | null; scope?: string };

export function ProjectForm({ project, staff, accounts = [], from, customer }: { project?: Project; staff: StaffMember[]; accounts?: StaffMember[]; from?: ProjectSource; /** Chosen when the page was opened from a customer. */ customer?: number }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveProject.bind(null, project?.id ?? null), {});
  const id = useId();
  return <form className="form-stack" action={action}>
    {from && <input type="hidden" name={from.field} value={from.id} />}
    {!project && <div className="field">
      <label htmlFor={id}>{t("Customer account")}</label>
      <select id={id} name="customer_account_id" required defaultValue={from?.customer ?? customer ?? ""}>
        <option value="" disabled>{t("Select an account")}</option>
        {accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}
      </select>
    </div>}
    <label className="field">{t("Project name")}<input name="name" required maxLength={180} defaultValue={project?.name ?? from?.title} /></label>
    <label className="field">{t("Project summary")}<textarea name="summary" rows={4} required maxLength={5000} defaultValue={project?.summary ?? from?.description?.slice(0, 5000) ?? ""} /></label>
    <label className="field">{t("Start date (optional)")}<input type="date" name="starts_on" defaultValue={project?.starts_on ?? from?.starts_on ?? ""} /></label>
    <label className="field">{t("Scope of work (optional, staff only)")}
      <span className="field-hint">{t("Start a line with “Day 1:” or “Step 2 -” to plan that day. The lines under it are its details.")}</span>
      <textarea name="scope_of_work" rows={6} maxLength={60000} defaultValue={project?.scope_of_work ?? from?.scope ?? ""} /></label>
    <div className="field"><label htmlFor={`${id}-status`}>{t("Project status")}</label>
      <select id={`${id}-status`} name="status" defaultValue={project?.status ?? "planning"}><Options options={projectStatuses} /></select>
    </div>
    <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={project?.client_visible ?? false} /> {t("Show project and summary in customer portal")}</label>
    <label className="staff-option"><input type="checkbox" name="permit_required" defaultChecked={project?.permit_required ?? false} /> {t("Permit needed: the project can't be finished until every permit passes final inspection")}</label>
    <PeoplePicker name="member_ids" legend={t("Project team")} options={staff} selected={project?.members?.map(({ id }) => id) ?? []} />
    <Feedback state={state} />
    <div><Button variant="primary" type="submit" disabled={busy || (!project && !accounts.length)}>{busy ? t("Saving…") : project ? t("Update project") : t("Create project")}</Button></div>
  </form>;
}

export function TaskForm({ projectId, task, staff, from }: { projectId: number | null; task?: Task; staff: StaffMember[]; from?: LinkedRecord }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveTask.bind(null, projectId, task?.id ?? null), {});
  const statusId = useId();
  return <form className="form-stack" action={action}>
    {from && <input type="hidden" name={from.field} value={from.id} />}
    <label className="field">{t("Task name")}<input name="name" required maxLength={180} defaultValue={task?.name} /></label>
    <label className="field">{t("Internal description")}<textarea name="description" rows={3} maxLength={5000} defaultValue={task?.description ?? ""} /></label>
    <div className="field"><label htmlFor={statusId}>{t("Task status")}</label>
      <select id={statusId} name="status" defaultValue={task?.status ?? "not_started"}><Options options={taskStatuses} /></select>
    </div>
    <label className="field">{t("Due date")}<input name="due_on" type="date" defaultValue={task?.due_on?.slice(0, 10)} /></label>
    <fieldset className="repeat-fields"><legend>{t("Repeat (optional)")}</legend>
      <p className="muted">{t("A fresh copy, with the same people and an unticked checklist, is created each cycle after the due date.")}</p>
      <div className="form-grid">
        <label className="field">{t("Every")}<input name="repeat_every" type="number" inputMode="numeric" min={1} max={365} defaultValue={task?.repeat_every ?? ""} placeholder={t("Doesn't repeat")} /></label>
        <label className="field">{t("Unit")}<select name="repeat_unit" defaultValue={task?.repeat_unit ?? "week"}>
          {repeatUnits.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}
        </select></label>
        <label className="field">{t("Stop after (copies)")}<input name="repeat_cycles" type="number" inputMode="numeric" min={1} max={500} defaultValue={task?.repeat_cycles ?? ""} placeholder={t("Never")} /></label>
      </div>
    </fieldset>
    {projectId !== null && <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={task?.client_visible ?? false} /> {t("Show task name, status and due date in customer portal")}</label>}
    <PeoplePicker name="assignee_ids" legend={t("Task assignees")} options={staff} selected={task?.assignees.map(({ id }) => id) ?? []} />
    <PeoplePicker name="follower_ids" legend={t("Followers (hear about comments and status changes)")} options={staff} selected={task?.followers?.map(({ id }) => id) ?? []} />
    <Feedback state={state} />
    <div><Button variant="primary" type="submit" disabled={busy}>{busy ? t("Saving…") : task ? t("Update task") : t("Create task")}</Button></div>
  </form>;
}

export function TaskStatusForm({ task }: { task: Task }) {
  const t = useT();
  const [state, action, busy] = useActionState(setTaskStatus.bind(null, task.id), {});
  const id = useId();
  return <form className="form-stack" action={action}>
    <div className="field"><label htmlFor={id}>{t("Task status")}</label>
      <select id={id} name="status" defaultValue={task.status}><Options options={taskStatuses} /></select>
    </div>
    <Feedback state={state} />
    <div><Button type="submit" variant="primary" disabled={busy}>{t("Update status")}</Button></div>
  </form>;
}
