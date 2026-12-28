"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requirePermission, requireUser } from "./api";
import { parseCents } from "./sales";

export type DeliveryState = { saved?: boolean; message?: string; fields?: Record<string, string[]> };

function errorState(error: unknown): DeliveryState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: "Check the highlighted fields.", fields: error.fields };
    if (error.status === 403) return { message: "You do not have permission to make this change." };
    if (error.status === 404) return { message: "This record is unavailable. Refresh and try again." };
  }
  return { message: "Unable to save your changes. Try again." };
}

function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

const links = ["agreement_id", "sales_document_id", "customer_account_id", "lead_id", "support_ticket_id", "expense_id"];
/** The contract, proposal, estimate or invoice a new project is made from, or whatever a task is about. */
const linkedRecord = (form: FormData) => Object.fromEntries(links.flatMap((name) => Number(form.get(name)) ? [[name, Number(form.get(name))]] : []));

function refresh() {
  for (const path of ["/admin/projects", "/admin/tasks", "/admin/trash", "/portal"]) revalidatePath(path, "layout");
}

export async function saveProject(id: number | null, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  const billing = text(form, "billing_type") || "fixed";
  const [cost, rate] = ["cost", "rate"].map((name) => text(form, name).trim() ? parseCents(text(form, name)) : null);
  const hours = text(form, "estimated_hours").trim() ? Number(text(form, "estimated_hours")) : null;
  const wrong = {
    ...(billing === "fixed" && text(form, "cost").trim() && cost === null ? { cost: ["Enter an amount in dollars, like 12500."] } : {}),
    ...(billing === "project_hours" && text(form, "rate").trim() && rate === null ? { rate: ["Enter an amount in dollars, like 85."] } : {}),
    ...(hours !== null && !(hours >= 0) ? { hours: ["Enter the hours as a number, like 120.5."] } : {}),
  };
  if (Object.keys(wrong).length) return { message: "Check the highlighted fields.", fields: wrong };
  let response: { data: { id: number } };
  try {
    response = await crmApi(id ? `/projects/${id}` : "/projects", {
      method: id ? "PUT" : "POST",
      body: {
        ...(id ? {} : { customer_account_id: Number(form.get("customer_account_id")), ...linkedRecord(form) }),
        name: text(form, "name"),
        summary: text(form, "summary"),
        ...(Number(form.get("project_status_id")) ? { project_status_id: Number(form.get("project_status_id")) } : { status: text(form, "status") }),
        client_visible: form.has("client_visible"),
        permit_required: form.has("permit_required"),
        starts_on: text(form, "starts_on") || null,
        deadline_on: text(form, "deadline_on") || null,
        billing_type: billing,
        cost_cents: billing === "fixed" ? cost : null,
        rate_cents: billing === "project_hours" ? rate : null,
        estimated_hours: hours,
        progress: form.has("progress_from_tasks") ? null : Number(text(form, "progress")) || 0,
        scope_of_work: text(form, "scope_of_work").trim() || null,
        member_ids: form.getAll("member_ids").map(Number),
      },
    });
  } catch (error) {
    // The final inspection gate explains itself; show its message rather than a generic one.
    if (error instanceof ApiError && error.status === 422 && error.fields.status?.[0]) return { message: error.fields.status[0], fields: error.fields };
    return errorState(error);
  }
  refresh();
  redirect(`/admin/projects/${response.data.id}?saved=${id ? "changes" : "new"}`);
}

/** "Repeat every N unit" from the task form; an empty number means the task doesn't repeat. */
function repeatRule(form: FormData) {
  const every = Number(text(form, "repeat_every"));
  const cycles = Number(text(form, "repeat_cycles"));
  if (!Number.isInteger(every) || every < 1) return { repeat_every: null, repeat_unit: null, repeat_cycles: null };
  return { repeat_every: every, repeat_unit: text(form, "repeat_unit") || "week", repeat_cycles: Number.isInteger(cycles) && cycles > 0 ? cycles : null };
}

/** Project tasks need projects.manage (the API checks); any staff member can keep standalone to-dos. */
export async function saveTask(projectId: number | null, id: number | null, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  if (projectId === null) await requireUser("staff");
  else await requirePermission("projects.manage");
  const rate = text(form, "hourly_rate").trim() ? parseCents(text(form, "hourly_rate")) : null;
  if (rate === null && text(form, "hourly_rate").trim()) return { message: "Check the highlighted fields.", fields: { rate: ["Enter an amount in dollars, like 85."] } };
  let response: { data: { id: number } };
  try {
    response = await crmApi(id ? `/tasks/${id}` : "/tasks", {
      method: id ? "PUT" : "POST",
      body: {
        ...(id ? form.has("related_shown") ? { ...Object.fromEntries(links.map((name) => [name, null])), ...linkedRecord(form) } : {} : { project_id: projectId, ...linkedRecord(form), checklist: form.getAll("checklist").map(String).slice(0, 100) }),
        name: text(form, "name"),
        is_public: form.has("is_public"),
        description: text(form, "description"),
        status: text(form, "status"),
        due_on: text(form, "due_on"),
        starts_on: text(form, "starts_on") || null,
        ...(text(form, "priority") ? { priority: text(form, "priority") } : {}),
        ...(form.has("project_milestone_id") ? { project_milestone_id: Number(form.get("project_milestone_id")) || null } : {}),
        ...(form.has("billing_shown") ? { billable: form.has("billable"), hourly_rate_cents: rate } : {}),
        client_visible: form.has("client_visible"),
        assignee_ids: form.getAll("assignee_ids").map(Number),
        follower_ids: form.getAll("follower_ids").map(Number),
        ...repeatRule(form),
      },
    });
  } catch (error) {
    return errorState(error);
  }
  if (!id) {
    // The task is there now. What doesn't make it with it can be added on its page, so that only gets a note.
    const task = response.data.id, tags = text(form, "tags").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20);
    const files = form.getAll("files").filter((file): file is File => file instanceof File && file.size > 0);
    let missed = false;
    if (tags.length) await crmApi("/record-tags/record", { method: "PUT", body: { record_type: "task", record_id: task, tags } }).catch(() => { missed = true; });
    for (const file of files) {
      const body = new FormData();
      body.set("file", file);
      await crmApi(`/records/task/${task}/files`, { method: "POST", body }).catch(() => { missed = true; });
    }
    refresh();
    redirect(`/admin/tasks/${task}?saved=${missed ? "partly" : "new"}`);
  }
  refresh();
  return { saved: true, message: "Task updated." };
}

/** Follow a task to hear about its comments and status changes, or stop following it. */
export async function setFollowing(id: number, follow: boolean): Promise<DeliveryState> {
  await requireUser("staff");
  try {
    await crmApi(`/tasks/${id}/follow`, { method: follow ? "POST" : "DELETE" });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  if (!follow) {
    // Following may have been the only reason this to-do was visible.
    const stillVisible = await crmApi(`/tasks/${id}`).then(() => true).catch(() => false);
    if (!stillVisible) redirect("/admin/tasks");
  }
  return { saved: true, message: follow ? "You're following this task." : "You stopped following this task." };
}

export async function deleteDeliveryRecord(type: "projects" | "tasks", id: number, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  // Creators may delete their own standalone tasks; the API checks every other case.
  if (type === "tasks") await requireUser("staff");
  else await requirePermission("projects.manage");
  if (type !== "projects" && type !== "tasks") return { message: "Record type is unavailable." };
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  try {
    await crmApi(`/${type}/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  redirect(`/admin/${type}`);
}

/** Adds or changes a permit on a project. */
export async function savePermit(project: number, id: number | null, revision: number | null, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  const date = (key: string) => text(form, key) || null;
  try {
    await crmApi(id ? `/projects/${project}/permits/${id}` : `/projects/${project}/permits`, {
      method: id ? "PUT" : "POST",
      body: {
        permit_type: text(form, "permit_type").trim(), permit_number: text(form, "permit_number").trim() || null,
        jurisdiction: text(form, "jurisdiction").trim() || null, stage: text(form, "stage") || "planned",
        applied_on: date("applied_on"), issued_on: date("issued_on"), expires_on: date("expires_on"), final_passed_on: date("final_passed_on"),
        notes: text(form, "notes").trim() || null, ...(id ? { revision } : {}),
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the permit details.", fields: error.fields };
    return errorState(error);
  }
  revalidatePath(`/admin/projects/${project}`);
  return { saved: true, message: id ? "Permit saved." : "Permit added." };
}

export async function deletePermit(project: number, id: number, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/projects/${project}/permits/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/projects/${project}`);
  return { saved: true };
}

/** Dollars typed by a person ("1,250.50", "-300") as signed cents, or null when it isn't a number. */
function cents(value: string): number | null {
  const clean = value.replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export async function saveChangeOrder(project: number, id: number | null, revision: number | null, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  const amount = cents(text(form, "amount"));
  if (amount === null) return { message: "Enter the amount in dollars, for example 1250 or -300.", fields: { amount: ["Enter the amount in dollars."] } };
  const days = text(form, "schedule_days").trim();
  try {
    await crmApi(id ? `/projects/${project}/change-orders/${id}` : `/projects/${project}/change-orders`, {
      method: id ? "PUT" : "POST",
      body: { title: text(form, "title").trim(), description: text(form, "description").trim() || null, amount_cents: amount,
        schedule_days: days === "" ? null : Number(days), ...(id ? { revision } : {}) },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the change order.", fields: error.fields };
    return errorState(error);
  }
  revalidatePath(`/admin/projects/${project}`);
  return { saved: true, message: id ? "Change order saved." : "Change order drafted." };
}

export async function changeOrderAction(project: number, id: number, revision: number, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  const action = text(form, "action") === "void" ? "void" : "approve";
  try {
    await crmApi(`/projects/${project}/change-orders/${id}/transition`, { method: "POST", body: { action, approval_reference: text(form, "approval_reference").trim() || null, revision } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "That didn't work.", fields: error.fields };
    return errorState(error);
  }
  revalidatePath(`/admin/projects/${project}`);
  return { saved: true, message: action === "approve" ? "Change order approved." : "Change order voided." };
}

export async function deleteChangeOrder(project: number, id: number, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/projects/${project}/change-orders/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Only a draft can be deleted." };
    return errorState(error);
  }
  revalidatePath(`/admin/projects/${project}`);
  return { saved: true };
}

/** Creates a task for each "Day N:" heading in the project's scope that has none yet. */
export async function convertScope(project: number): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  let result: { data: { created: number; skipped: number } };
  try {
    result = await crmApi(`/projects/${project}/scope-tasks`, { method: "POST", body: {} });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "That didn't work.", fields: error.fields };
    return errorState(error);
  }
  refresh();
  const { created, skipped } = result.data;
  const t = await getT();
  const made = t(created === 1 ? "Created 1 task." : "Created {count} tasks.", { count: created });
  const had = skipped ? ` ${t(skipped === 1 ? "1 already had one." : "{count} already had one.", { count: skipped })}` : "";
  return { saved: true, message: created ? made + had : "No new tasks. Each day already has one, or its task was deleted." };
}
