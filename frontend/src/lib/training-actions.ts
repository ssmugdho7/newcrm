"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import type { TrainingActionState, TrainingArticle, TrainingBook } from "./training";

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

const validId = (id: number | null) => id === null || (Number.isSafeInteger(id) && id > 0);

const problems = {
  book: { gone: "This book no longer exists.", failed: "The book could not be saved. Try again." },
  article: { gone: "This article no longer exists.", failed: "The article could not be saved. Try again." },
} as const;

function failure(error: unknown, what: keyof typeof problems): TrainingActionState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
    if (error.status === 403) return { message: "You do not have permission to change training manuals." };
    if (error.status === 404) return { message: problems[what].gone };
  }
  return { message: problems[what].failed };
}

function refresh() {
  revalidatePath("/admin/training", "layout");
  revalidatePath("/portal/help", "layout");
}

/** Creates (id null) or updates a book and who may read it. The API checks the grant and the readers. */
export async function saveBook(id: number | null, _: TrainingActionState, data: FormData): Promise<TrainingActionState> {
  await requirePermission("training.manage");
  if (!validId(id)) return { message: "Invalid book." };
  const everyone = data.get("access") !== "selected";
  const body = {
    name: text(data, "name"),
    description: text(data, "description") || null,
    everyone,
    customer_visible: data.get("customer_visible") === "on",
    member_ids: everyone ? [] : data.getAll("member_ids").map(Number).filter((value) => Number.isSafeInteger(value) && value > 0),
  };
  if (!body.name) return { message: "Give the book a name.", fields: { name: ["Give the book a name."] } };
  let saved: TrainingBook;
  try {
    saved = (await crmApi<{ data: TrainingBook }>(id === null ? "/training/books" : `/training/books/${id}`, { method: id === null ? "POST" : "PATCH", body })).data;
  } catch (error) {
    return failure(error, "book");
  }
  refresh();
  redirect(`/admin/training/books/${saved.id}`);
}

export async function deleteBook(id: number, _: TrainingActionState, data: FormData): Promise<TrainingActionState> {
  await requirePermission("training.manage");
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/training/books/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error, "book");
  }
  refresh();
  redirect("/admin/training");
}

/** Creates (id null) or updates an article. The API cleans the HTML. */
export async function saveTrainingArticle(id: number | null, _: TrainingActionState, data: FormData): Promise<TrainingActionState> {
  await requirePermission("training.manage");
  if (!validId(id)) return { message: "Invalid article." };
  const body = {
    title: text(data, "title"),
    training_book_id: Number(text(data, "training_book_id")) || 0,
    summary: text(data, "summary") || null,
    body: String(data.get("body") ?? ""),
    for_customers: data.get("for_customers") === "on",
    published: data.get("published") === "on",
  };
  if (!body.title) return { message: "Give the article a title.", fields: { title: ["Give the article a title."] } };
  if (!body.training_book_id) return { message: "Pick a book.", fields: { training_book_id: ["Pick a book."] } };
  let saved: TrainingArticle;
  try {
    saved = (await crmApi<{ data: TrainingArticle }>(id === null ? "/training/articles" : `/training/articles/${id}`, { method: id === null ? "POST" : "PATCH", body })).data;
  } catch (error) {
    return failure(error, "article");
  }
  refresh();
  redirect(`/admin/training/articles/${saved.id}`);
}

export async function deleteTrainingArticle(id: number, bookId: number, _: TrainingActionState, data: FormData): Promise<TrainingActionState> {
  await requirePermission("training.manage");
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/training/articles/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error, "article");
  }
  refresh();
  redirect(`/admin/training/books/${bookId}`);
}
