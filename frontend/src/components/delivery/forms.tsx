"use client";

import { useActionState, useId } from "react";
import type { StaffMember } from "@/lib/crm";
import { projectStatuses, repeatUnits, taskStatuses, type Project, type Task } from "@/lib/delivery";
import { saveProject, saveTask, setTaskStatus, type DeliveryState } from "@/lib/delivery-actions";
import { Button } from "@/components/ui";

function Options({ options }: { options: Record<string, string> }) {
  return Object.entries(options).map(([value, label]) => <option value={value} key={value}>{label}</option>);
}

export function StaffCheckboxes({ name, legend, options, selected }: { name: string; legend: string; options: StaffMember[]; selected: number[] }) {
  return <fieldset className="staff-picker"><legend>{legend}</legend>
    {options.length ? <div className="staff-options">{options.map((staff) => <label className="staff-option" key={staff.id}>
      <input type="checkbox" name={name} value={staff.id} defaultChecked={selected.includes(staff.id)} /> {staff.name}
    </label>)}</div> : <p>No staff available.</p>}
  </fieldset>;
}

function Feedback({ state }: { state: DeliveryState }) {
  return <>{state.message && <div className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>
    {state.message}
    {state.fields && <ul>{Object.values(state.fields).flat().map((error, index) => <li key={index}>{error}</li>)}</ul>}
  </div>}</>;
}

export function ProjectForm({ project, staff, accounts = [] }: { project?: Project; staff: StaffMember[]; accounts?: StaffMember[] }) {
  const [state, action, busy] = useActionState(saveProject.bind(null, project?.id ?? null), {});
  const id = useId();
  return <form className="form-stack" action={action}>
    {!project && <div className="field">
      <label htmlFor={id}>Customer account</label>
      <select id={id} name="customer_account_id" required defaultValue="">
        <option value="" disabled>Select an account</option>
        {accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}
      </select>
    </div>}
    <label className="field">Project name<input name="name" required maxLength={180} defaultValue={project?.name} /></label>
    <label className="field">Project summary<textarea name="summary" rows={4} required maxLength={5000} defaultValue={project?.summary} /></label>
    <label className="field">Start date (optional)<input type="date" name="starts_on" defaultValue={project?.starts_on ?? ""} /></label>
    <label className="field">Scope of work (optional, staff only)
      <span className="field-hint">Start a line with &ldquo;Day 1:&rdquo; or &ldquo;Step 2 -&rdquo; to plan that day. The lines under it are its details.</span>
      <textarea name="scope_of_work" rows={6} maxLength={60000} defaultValue={project?.scope_of_work ?? ""} /></label>
    <div className="field"><label htmlFor={`${id}-status`}>Project status</label>
      <select id={`${id}-status`} name="status" defaultValue={project?.status ?? "planning"}><Options options={projectStatuses} /></select>
    </div>
    <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={project?.client_visible ?? false} /> Show project and summary in customer portal</label>
    <label className="staff-option"><input type="checkbox" name="permit_required" defaultChecked={project?.permit_required ?? false} /> Permit needed: the project can&apos;t be finished until every permit passes final inspection</label>
    <StaffCheckboxes name="member_ids" legend="Project team" options={staff} selected={project?.members?.map(({ id }) => id) ?? []} />
    <Feedback state={state} />
    <div><Button variant="primary" type="submit" disabled={busy || (!project && !accounts.length)}>{busy ? "Saving…" : project ? "Update project" : "Create project"}</Button></div>
  </form>;
}

export function TaskForm({ projectId, task, staff }: { projectId: number | null; task?: Task; staff: StaffMember[] }) {
  const [state, action, busy] = useActionState(saveTask.bind(null, projectId, task?.id ?? null), {});
  const statusId = useId();
  return <form className="form-stack" action={action}>
    <label className="field">Task name<input name="name" required maxLength={180} defaultValue={task?.name} /></label>
    <label className="field">Internal description<textarea name="description" rows={3} maxLength={5000} defaultValue={task?.description ?? ""} /></label>
    <div className="field"><label htmlFor={statusId}>Task status</label>
      <select id={statusId} name="status" defaultValue={task?.status ?? "not_started"}><Options options={taskStatuses} /></select>
    </div>
    <label className="field">Due date<input name="due_on" type="date" defaultValue={task?.due_on?.slice(0, 10)} /></label>
    <fieldset className="repeat-fields"><legend>Repeat (optional)</legend>
      <p className="muted">A fresh copy, with the same people and an unticked checklist, is created each cycle after the due date.</p>
      <div className="form-grid">
        <label className="field">Every<input name="repeat_every" type="number" inputMode="numeric" min={1} max={365} defaultValue={task?.repeat_every ?? ""} placeholder="Doesn't repeat" /></label>
        <label className="field">Unit<select name="repeat_unit" defaultValue={task?.repeat_unit ?? "week"}>
          {repeatUnits.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="field">Stop after (copies)<input name="repeat_cycles" type="number" inputMode="numeric" min={1} max={500} defaultValue={task?.repeat_cycles ?? ""} placeholder="Never" /></label>
      </div>
    </fieldset>
    {projectId !== null && <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={task?.client_visible ?? false} /> Show task name, status and due date in customer portal</label>}
    <StaffCheckboxes name="assignee_ids" legend="Task assignees" options={staff} selected={task?.assignees.map(({ id }) => id) ?? []} />
    <StaffCheckboxes name="follower_ids" legend="Followers (hear about comments and status changes)" options={staff} selected={task?.followers?.map(({ id }) => id) ?? []} />
    <Feedback state={state} />
    <div><Button variant="primary" type="submit" disabled={busy}>{busy ? "Saving…" : task ? "Update task" : "Create task"}</Button></div>
  </form>;
}

export function TaskStatusForm({ task }: { task: Task }) {
  const [state, action, busy] = useActionState(setTaskStatus.bind(null, task.id), {});
  const id = useId();
  return <form className="form-stack" action={action}>
    <div className="field"><label htmlFor={id}>Task status</label>
      <select id={id} name="status" defaultValue={task.status}><Options options={taskStatuses} /></select>
    </div>
    <Feedback state={state} />
    <div><Button type="submit" variant="primary" disabled={busy}>Update status</Button></div>
  </form>;
}
