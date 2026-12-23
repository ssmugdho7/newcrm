"use client";

import { createPortal } from "react-dom";
import { useT } from "@/components/i18n-provider";
import { PeoplePicker } from "@/components/people-picker";
import { FormDialog } from "@/components/projects/form-dialog";
import type { StaffMember } from "@/lib/crm";
import { taskPriorities, taskStatuses, type Task } from "@/lib/delivery";
import { changeTasks, copyTask } from "@/lib/task-actions";

/** The legacy "Bulk actions" window: what is left empty stays as it is. */
export function TaskBulkDialog({ ids, staff, onSaved, onClose }: { ids: number[]; staff: StaffMember[]; onSaved?: () => void; onClose: () => void }) {
  const t = useT();
  const same = <option value="">{t("Leave as it is")}</option>;
  return createPortal(<FormDialog title={ids.length === 1 ? t("Change 1 task") : t("Change {count} tasks", { count: ids.length })} submit={t("Save changes")} onClose={onClose}
    action={async (state, data) => { const result = await changeTasks(ids, state, data); if (result.saved) onSaved?.(); return result; }}>
    <div className="form-grid">
      <label className="field">{t("Status")}<select name="status">{same}{Object.entries(taskStatuses).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
      <label className="field">{t("Priority")}<select name="priority">{same}{Object.entries(taskPriorities).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
      <label className="field">{t("Due date")}<input type="date" name="due_on" /></label>
      <label className="field">{t("Billable")}<select name="billable">{same}<option value="yes">{t("Yes")}</option><option value="no">{t("No")}</option></select></label>
      <label className="field">{t("Add tags (comma separated)")}<input name="tags" maxLength={400} autoComplete="off" /></label>
    </div>
    {staff.length > 0 && <PeoplePicker name="assignee_ids" legend={t("Add people")} options={staff} hint={t("They join whoever is on the tasks already. On a project's task only its team can be added.")} />}
  </FormDialog>, document.body);
}

export function TaskCopyDialog({ task, onClose }: { task: Pick<Task, "id" | "name">; onClose: () => void }) {
  const t = useT();
  const parts = { assignees: "The people assigned", followers: "The followers", checklist: "The checklist, unticked", tags: "The tags" };
  return createPortal(<FormDialog title={t("Copy task")} submit={t("Copy task")} onClose={onClose} action={copyTask.bind(null, task.id)}>
    <label className="field">{t("Task name")}<input name="name" required maxLength={180} defaultValue={task.name} /></label>
    <div className="form-grid"><label className="field">{t("Task status")}<select name="status" defaultValue="not_started">{Object.entries(taskStatuses).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
      <label className="field">{t("Start date")}<input type="date" name="starts_on" /></label><label className="field">{t("Due date")}<input type="date" name="due_on" /></label></div>
    <fieldset className="copy-fields"><legend>{t("Copy along")}</legend>{Object.entries(parts).map(([name, label]) => <label key={name} className="checkbox-row"><input type="checkbox" name={name} defaultChecked /> {t(label)}</label>)}</fieldset>
  </FormDialog>, document.body);
}
