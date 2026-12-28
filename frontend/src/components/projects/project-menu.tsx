"use client";

import Link from "@/platform/link";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { ListChecks } from "lucide-react";
import { FormDialog } from "./form-dialog";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Menu } from "@/components/menu";
import { visitPortal } from "@/lib/customer-actions";
import { adjustTimeline, deleteProject, pinProject, setProjectStatus, type ProjectActionState } from "@/lib/project-actions";
import type { ProjectStatusOption } from "@/lib/project-list";

type Props = {
  project: { id: number; name: string; customer: number; status: number | null; starts_on: string | null; deadline_on: string | null; client_visible: boolean };
  statuses: ProjectStatusOption[]; pinned: boolean; openTasks: number; manage: boolean;
  /** The contact whose portal an administrator can look at. */
  visit: number | null;
};

/** What the legacy buttons did: mark as another status, adjust the timeline, and the rest under More. */
export function ProjectMenu({ project, statuses, pinned, openTasks, manage, visit }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<"delete" | "timeline" | ProjectStatusOption | null>(null);
  const [state, setState] = useState<ProjectActionState>({});
  const [busy, start] = useTransition();
  const run = (work: () => Promise<ProjectActionState | void>) => start(async () => setState(await work() ?? {}));
  const choose = (status: ProjectStatusOption) => status.phase === "completed" && openTasks > 0 ? setAsking(status) : run(() => setProjectStatus(project.id, status.id));
  return <>
    {manage && <Menu label={t("Mark as")} icon={<ListChecks size={16} aria-hidden="true" />} disabled={busy}>
      <div className="menu-scroll">{statuses.map((status) => <button key={status.id} type="button" className="menu-item" aria-current={status.id === project.status || undefined} disabled={status.id === project.status} onClick={() => choose(status)}>
        <span className="status-dot" style={{ background: status.color }} aria-hidden="true" />{t(status.name)}</button>)}</div>
    </Menu>}
    <Menu label={t("More")} disabled={busy}>
      <button type="button" className="menu-item" onClick={() => run(() => pinProject(project.id, !pinned))}>{pinned ? t("Unpin project") : t("Pin project")}</button>
      {manage && <button type="button" className="menu-item" onClick={() => setAsking("timeline")}>{t("Adjust timeline")}</button>}
      {manage && <Link className="menu-item" href={`/admin/projects/${project.id}/copy`}>{t("Copy project")}</Link>}
      <Link className="menu-item" href={`/admin/calendar/new?project=${project.id}`}>{t("Book appointment")}</Link>
      <a className="menu-item" href={`/project-closeout/${project.id}`} download>{t("Closeout PDF")}</a>
      {visit !== null && project.client_visible && <button type="button" className="menu-item" onClick={() => run(() => visitPortal(project.customer, visit, `/portal/projects/${project.id}`))}>{t("View project as customer")}</button>}
      {manage && <button type="button" className="menu-item danger-text" onClick={() => setAsking("delete")}>{t("Delete project")}</button>}
    </Menu>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {asking === "delete" && createPortal(<DeletePrompt title={t("Move this project to Trash?")} description={t("The project, tasks and milestones will disappear from the active workspace. Restore the project to make its active items available again.")}
      action={deleteProject.bind(null, project.id)} onClose={() => setAsking(null)} />, document.body)}
    {asking === "timeline" && createPortal(<FormDialog title={t("Adjust timeline")} submit={t("Save")} action={adjustTimeline.bind(null, project.id)} onClose={() => setAsking(null)}>
      <div className="form-grid"><label className="field">{t("Start date")}<input type="date" name="starts_on" defaultValue={project.starts_on ?? ""} /></label>
        <label className="field">{t("Deadline")}<input type="date" name="deadline_on" defaultValue={project.deadline_on ?? ""} /></label></div>
      <label className="field">{t("Reason or delay note")}<span className="field-hint">{t("Kept in the project's activity with your name. Leave the dates as they are to only note a delay.")}</span>
        <input name="reason" maxLength={200} placeholder={t("Rain delay, waiting on materials…")} /></label>
    </FormDialog>, document.body)}
    {asking && typeof asking === "object" && createPortal(<FormDialog title={t("Mark the project as {status}?", { status: t(asking.name) })} submit={t("Mark as {status}", { status: t(asking.name) })}
      action={(_, data) => setProjectStatus(project.id, asking.id, data.get("finish") === "on")} onClose={() => setAsking(null)}>
      <label className="checkbox-row"><input type="checkbox" name="finish" defaultChecked /> {openTasks === 1 ? t("Also complete the 1 open task") : t("Also complete the {count} open tasks", { count: openTasks })}</label>
    </FormDialog>, document.body)}
  </>;
}
