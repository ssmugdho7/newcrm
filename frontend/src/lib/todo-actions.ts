"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";
import type { TodoStatus } from "./todos";

export type TodoState = { saved?: boolean; message?: string; stamp?: number };

const statuses: TodoStatus[] = ["todo", "doing", "done"];

function failure(error: unknown): TodoState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the item and try again." };
    if (error.status === 404) return { message: "This item is no longer on your list. Reload the page." };
    if (error.status === 429) return { message: "That's a lot of changes at once. Wait a moment and try again." };
  }
  return { message: "That didn't save. Try again." };
}

export async function addTodo(_: TodoState, form: FormData): Promise<TodoState> {
  await requireUser("staff");
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { message: "Write what needs doing." };
  const status = String(form.get("status") ?? "todo");
  try {
    await crmApi("/todos", { method: "POST", body: { body, status: statuses.includes(status as TodoStatus) ? status : "todo" } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/todos");
  return { saved: true, message: "Added to your list.", stamp: Date.now() };
}

export async function renameTodo(id: number, _: TodoState, form: FormData): Promise<TodoState> {
  await requireUser("staff");
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { message: "Write what needs doing." };
  try {
    await crmApi(`/todos/${id}`, { method: "PATCH", body: { body } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/todos");
  return { saved: true, stamp: Date.now() };
}

/** Puts these items, in this order, into one column. Drag and drop, "Move to" and the arrows all use it. */
export async function placeTodos(status: TodoStatus, ids: number[]): Promise<TodoState> {
  await requireUser("staff");
  if (!statuses.includes(status) || !ids.length || ids.length > 500 || ids.some((id) => !Number.isInteger(id) || id < 1)) return { message: "That move isn't possible." };
  try {
    await crmApi("/todos/reorder", { method: "POST", body: { status, ids } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/todos");
  return { saved: true };
}

export async function deleteTodo(id: number, _: TodoState, form: FormData): Promise<TodoState> {
  await requireUser("staff");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/todos/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/todos");
  return { saved: true };
}
