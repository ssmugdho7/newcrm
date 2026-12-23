"use client";

import { useActionState, useId, useState } from "react";
import type { StaffMember } from "@/lib/crm";
import { repeatUnits, taskPriorities, taskStatuses, type Project, type RelatedKind, type Task } from "@/lib/delivery";
import { saveProject, saveTask, type DeliveryState } from "@/lib/delivery-actions";
import type { RelatedChoice } from "@/lib/task-list";
import { billingTypes, projectPhases, type ProjectStatusOption } from "@/lib/project-list";
import { FileField } from "@/components/file-field";
import { PeoplePicker } from "@/components/people-picker";
import { RelatedPicker } from "@/components/tasks/related-picker";
import { useUploadTypes } from "@/components/upload-types-context";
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
    {state.fields && <ul>{Object.values(state.fields).flat().map((error, index) => <li key={index}>{t(error)}</li>)}</ul>}
  </div>}</>;
}

/** The record a new project is made from. */
type LinkedRecord = { field: "agreement_id" | "sales_document_id" | "customer_account_id"; id: number };
/** Details a new project takes from the contract, proposal or estimate it is made from. */
export type ProjectSource = LinkedRecord & { customer: number; title: string; description?: string | null; starts_on?: string | null; scope?: string; value_cents?: number };

export function ProjectForm({ project, staff, statuses, accounts = [], from, customer }: { project?: Project; staff: StaffMember[]; statuses: ProjectStatusOption[]; accounts?: StaffMember[]; from?: ProjectSource; /** Chosen when the page was opened from a customer. */ customer?: number }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveProject.bind(null, project?.id ?? null), {});
  const [billing, setBilling] = useState(project?.billing_type ?? "fixed");
  const [fromTasks, setFromTasks] = useState((project?.progress ?? null) === null);
  const [progress, setProgress] = useState(project?.progress ?? project?.percent ?? 0);
  const id = useId();
  const dollars = (cents?: number | null) => cents == null ? "" : (cents / 100).toFixed(2);
  const chosen = project ? project.project_status_id ?? "" : statuses.find(({ phase }) => phase === "planning")?.id ?? "";
  return <form className="form-stack" action={action} onReset={(event) => event.preventDefault()}>
    {from && <input type="hidden" name={from.field} value={from.id} />}
    {!project && <div className="field">
      <label htmlFor={id}>{t("Customer account")}</label>
      <select id={id} name="customer_account_id" required defaultValue={from?.customer ?? customer ?? ""}>
        <option value="" disabled>{t("Select an account")}</option>
        {accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}
      </select>
    </div>}
    <label className="field">{t("Project name")}<input name="name" required maxLength={180} defaultValue={project?.name ?? from?.title} /></label>
    <div className="form-grid">
      <div className="field"><label htmlFor={`${id}-status`}>{t("Project status")}</label>
        <input type="hidden" name="status" value={project?.status ?? "planning"} />
        <select id={`${id}-status`} name="project_status_id" defaultValue={chosen}>
          {chosen === "" && <option value="">{t(projectPhases[project?.status ?? "planning"])}</option>}
          {statuses.map((status) => <option key={status.id} value={status.id}>{t(status.name)}</option>)}</select></div>
      <label className="field">{t("Start date (optional)")}<input type="date" name="starts_on" defaultValue={project?.starts_on ?? from?.starts_on ?? ""} /></label>
      <label className="field">{t("Deadline (optional)")}<input type="date" name="deadline_on" defaultValue={project?.deadline_on ?? ""} /></label>
    </div>
    <div className="form-grid">
      <label className="field">{t("Billing type")}<select name="billing_type" value={billing} onChange={(event) => setBilling(event.target.value as typeof billing)}>{Object.entries(billingTypes).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
      {billing === "fixed" && <label className="field">{t("Contract value ($)")}<input name="cost" inputMode="decimal" defaultValue={dollars(project?.cost_cents ?? from?.value_cents)} placeholder="12500.00" /></label>}
      {billing === "project_hours" && <label className="field">{t("Rate per hour ($)")}<input name="rate" inputMode="decimal" defaultValue={dollars(project?.rate_cents)} placeholder="85.00" /></label>}
      <label className="field">{t("Estimated hours")}<input name="estimated_hours" inputMode="decimal" defaultValue={project?.estimated_hours ?? ""} /></label>
    </div>
    <div className="field"><label className="checkbox-row"><input type="checkbox" name="progress_from_tasks" checked={fromTasks} onChange={(event) => setFromTasks(event.target.checked)} /> {t("Work out the progress from the finished tasks")}</label>
      {!fromTasks && <label className="range-field"><span>{t("Progress {count}%", { count: progress })}</span><input type="range" name="progress" min={0} max={100} step={5} value={progress} onChange={(event) => setProgress(Number(event.target.value))} /></label>}</div>
    <label className="field">{t("Project summary")}<span className="field-hint">{t("Customers read this when the project is shown in their portal.")}</span><textarea name="summary" rows={5} maxLength={60000} defaultValue={project?.summary ?? from?.description?.slice(0, 5000) ?? ""} /></label>
    <label className="field">{t("Scope of work (optional, staff only)")}
      <span className="field-hint">{t("Start a line with “Day 1:” or “Step 2 -” to plan that day. The lines under it are its details.")}</span>
      <textarea name="scope_of_work" rows={6} maxLength={60000} defaultValue={project?.scope_of_work ?? from?.scope ?? ""} /></label>
    <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={project?.client_visible ?? false} /> {t("Show project and summary in customer portal")}</label>
    <label className="staff-option"><input type="checkbox" name="permit_required" defaultChecked={project?.permit_required ?? false} /> {t("Permit needed: the project can't be finished until every permit passes final inspection")}</label>
    <PeoplePicker name="member_ids" legend={t("Project team")} options={staff} selected={project?.members?.map(({ id }) => id) ?? []} />
    <Feedback state={state} />
    <div><Button variant="primary" type="submit" disabled={busy || (!project && !accounts.length)}>{busy ? t("Saving…") : project ? t("Update project") : t("Create project")}</Button></div>
  </form>;
}

export function TaskForm({ projectId, task, staff, related, relatedKinds = [], saved = [], uploads, milestones = [], money }: { /** What the task is about now, or will be. */ related?: RelatedChoice | null; /** What this person may tie a task to. */ relatedKinds?: RelatedKind[]; /** Checklist items kept for new tasks. */ saved?: { id: number; body: string }[]; /** A new task can take a first file along. */ uploads?: boolean; milestones?: { id: number; name: string }[]; /** This person may set what the work is billed at. */ money?: boolean; projectId: number | null; task?: Task; staff: StaffMember[] }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveTask.bind(null, projectId, task?.id ?? null), {});
  const types = useUploadTypes();
  const statusId = useId();
  return <form className="form-stack" action={action} onReset={(event) => event.preventDefault()}>
    {projectId === null && <RelatedPicker kinds={relatedKinds} chosen={related} />}
    <label className="field">{t("Task name")}<input name="name" required maxLength={180} defaultValue={task?.name} /></label>
    <label className="field">{t("Internal description")}<textarea name="description" rows={3} maxLength={5000} defaultValue={task?.description ?? ""} /></label>
    <div className="field"><label htmlFor={statusId}>{t("Task status")}</label>
      <select id={statusId} name="status" defaultValue={task?.status ?? "not_started"}><Options options={taskStatuses} /></select>
    </div>
    <div className="form-grid">
      <label className="field">{t("Priority")}<select name="priority" defaultValue={task?.priority ?? "medium"}><Options options={taskPriorities} /></select></label>
      <label className="field">{t("Start date")}<input name="starts_on" type="date" defaultValue={task?.starts_on?.slice(0, 10) ?? ""} /></label>
      <label className="field">{t("Due date")}<input name="due_on" type="date" defaultValue={task?.due_on?.slice(0, 10)} /></label>
      {milestones.length > 0 && <label className="field">{t("Milestone")}<select name="project_milestone_id" defaultValue={task?.project_milestone_id ?? ""}><option value="">{t("No milestone")}</option>{milestones.map((step) => <option key={step.id} value={step.id}>{step.name}</option>)}</select></label>}
      {money && <label className="field">{t("Rate per hour ($)")}<input name="hourly_rate" inputMode="decimal" defaultValue={task?.hourly_rate_cents == null ? "" : (task.hourly_rate_cents / 100).toFixed(2)} placeholder={t("The project's rate")} /></label>}
    </div>
    {money && <label className="staff-option"><input type="hidden" name="billing_shown" value="1" /><input type="checkbox" name="billable" defaultChecked={task?.billable ?? true} /> {t("Billable: its hours can go on an invoice")}</label>}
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
    <label className="staff-option"><input type="checkbox" name="is_public" defaultChecked={task?.is_public ?? false} /> {t("Public: every staff member can see it")}</label>
    {projectId !== null && <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={task?.client_visible ?? false} /> {t("Show task name, status and due date in customer portal")}</label>}
    <PeoplePicker name="assignee_ids" legend={t("Task assignees")} options={staff} selected={task?.assignees.map(({ id }) => id) ?? []} />
    <PeoplePicker name="follower_ids" legend={t("Followers (hear about comments and status changes)")} options={staff} selected={task?.followers?.map(({ id }) => id) ?? []} />
    {!task && <label className="field">{t("Tags (comma separated)")}<input name="tags" maxLength={400} autoComplete="off" /></label>}
    {!task && saved.length > 0 && <fieldset className="copy-fields"><legend>{t("Saved checklist items")}</legend><p className="field-hint">{t("Tick the ones this task needs. More can be added on its page.")}</p>
      <div className="saved-items">{saved.map((item) => <label key={item.id} className="checkbox-row"><input type="checkbox" name="checklist" value={item.body} /> {item.body}</label>)}</div></fieldset>}
    {!task && uploads && <FileField name="files" multiple maxFiles={10} maxTotalBytes={10 * 1024 * 1024} label={t("Files (optional)")} accept={types.accept} hint={types.hint} maxBytes={types.maxBytes} />}
    <Feedback state={state} />
    <div><Button variant="primary" type="submit" disabled={busy}>{busy ? t("Saving…") : task ? t("Update task") : t("Create task")}</Button></div>
  </form>;
}
