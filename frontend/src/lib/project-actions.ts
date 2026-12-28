"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requireAdmin, requirePermission, requireUser } from "./api";
import { parseCents } from "./sales";

export type ProjectActionState = { message?: string; saved?: boolean };

function failure(error: unknown): ProjectActionState {
  if (error instanceof ApiError) {
    if (error.status === 401) redirect("/admin/sign-in");
    if (error.status === 409 && error.reason) return { message: error.reason };
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again." };
    if (error.status === 403) return { message: "You do not have permission to make this change." };
    if (error.status === 404) return { message: "This record is unavailable. Refresh and try again." };
  }
  return { message: "Unable to save your changes. Try again." };
}

const text = (form: FormData, name: string) => { const value = form.get(name); return typeof value === "string" ? value.trim() : ""; };
const refresh = () => { for (const path of ["/admin/projects", "/admin/tasks", "/portal"]) revalidatePath(path, "layout"); };

/** Moves the chosen projects to one status. Those that still wait for a final inspection stay where they are. */
export async function moveProjects(ids: number[], status: number): Promise<ProjectActionState> {
  await requirePermission("projects.manage");
  let kept: number;
  try {
    ({ data: { kept } } = await crmApi<{ data: { changed: number; kept: number } }>("/projects/bulk", { method: "POST", body: { ids: ids.slice(0, 500), action: "status", project_status_id: status } }));
  } catch (error) { return failure(error); }
  refresh();
  if (kept) return { message: (await getT())(kept === 1 ? "1 stayed where it was: it needs a permit that hasn't passed its final inspection." : "{count} stayed where they were: they need permits that haven't passed their final inspection.", { count: kept }) };
  return { saved: true };
}

export async function deleteProjects(ids: number[], _: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  await requirePermission("projects.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi("/projects/bulk", { method: "POST", body: { ids: ids.slice(0, 500), action: "delete", confirmation: "DELETE" } });
  } catch (error) { return failure(error); }
  refresh();
  revalidatePath("/admin/trash");
  return { saved: true };
}

export async function deleteProject(id: number, _: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  const result = await deleteProjects([id], _, form);
  if (result.saved) redirect("/admin/projects?saved=deleted");
  return result;
}

export async function setProjectStatus(id: number, status: number, finishTasks = false): Promise<ProjectActionState> {
  await requirePermission("projects.manage");
  try {
    await crmApi(`/projects/${id}/status`, { method: "PATCH", body: { project_status_id: status, finish_tasks: finishTasks } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

/** New dates with the reason, or only the reason as a delay note. */
export async function adjustTimeline(id: number, _: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  await requirePermission("projects.manage");
  try {
    await crmApi(`/projects/${id}/timeline`, { method: "PATCH", body: { starts_on: text(form, "starts_on") || null, deadline_on: text(form, "deadline_on") || null, reason: text(form, "reason") || null } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

export async function pinProject(id: number, pinned: boolean): Promise<ProjectActionState> {
  await requireUser("staff");
  try {
    await crmApi(`/projects/${id}/pin`, { method: "PUT", body: { pinned } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

const copied = ["members", "milestones", "tasks", "checklists", "assignees", "followers"];
export async function copyProject(id: number, _: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  await requirePermission("projects.manage");
  let copy: number;
  try {
    ({ data: { id: copy } } = await crmApi<{ data: { id: number } }>(`/projects/${id}/copy`, { method: "POST", body: {
      name: text(form, "name"), customer_account_id: Number(form.get("customer_account_id")), project_status_id: Number(form.get("project_status_id")) || null,
      starts_on: text(form, "starts_on"), deadline_on: text(form, "deadline_on") || null, ...Object.fromEntries(copied.map((name) => [name, form.has(name)])),
    } }));
  } catch (error) { return failure(error); }
  refresh();
  redirect(`/admin/projects/${copy}?saved=copy`);
}

/** Starts a draft invoice from the project's price, hours and expenses, and opens it. */
export async function invoiceProject(id: number, _: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  await requirePermission("sales.manage");
  const lines = text(form, "lines");
  const amount = lines === "amount" ? parseCents(text(form, "amount")) : null;
  if (lines === "amount" && !amount) return { message: "Enter an amount in dollars, like 12500." };
  let invoice: number;
  try {
    ({ data: { id: invoice } } = await crmApi<{ data: { id: number } }>(`/projects/${id}/invoice`, { method: "POST", body: { lines, amount_cents: amount, task_ids: form.getAll("task_ids").map(Number), expense_ids: form.getAll("expense_ids").map(Number) } }));
  } catch (error) { return failure(error); }
  refresh();
  redirect(`/admin/sales/${invoice}`);
}

export async function saveProjectStatus(id: number | null, _: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  await requireAdmin();
  try {
    await crmApi(id ? `/project-statuses/${id}` : "/project-statuses", { method: id ? "PATCH" : "POST", body: { name: text(form, "name"), phase: text(form, "phase"), color: text(form, "color") } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

export async function removeProjectStatus(id: number, _: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  await requireAdmin();
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/project-statuses/${id}`, { method: "DELETE" });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

export async function orderProjectStatuses(ids: number[]): Promise<ProjectActionState> {
  await requireAdmin();
  try {
    await crmApi("/project-statuses/order", { method: "PUT", body: { ids } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}
