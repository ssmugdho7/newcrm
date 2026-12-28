"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import { isStatus, type ApplicationState } from "./job-applications";

const MAX_FILE = 10 * 1024 * 1024;

/** The public job application. No session is used; the API checks every field again. */
export async function submitJobApplication(questions: string[], _: ApplicationState, data: FormData): Promise<ApplicationState> {
  const body = new FormData();
  for (const name of ["first_name", "last_name", "email", "phone", "address", "position", "experience", "available_on", "employment_type", "education", "skills", "about", "reference", "emergency_contact", "signed_name", "agree", "company_fax"]) {
    const value = String(data.get(name) ?? "").trim();
    if (value) body.set(name, value);
  }
  for (const key of questions.filter((key) => /^[a-z0-9_]{1,40}$/.test(key))) {
    const answer = data.get(`answers.${key}`);
    if (answer === "yes" || answer === "no") body.set(`answers[${key}]`, answer);
  }
  for (const name of ["resume", "license"]) {
    const file = data.get(name);
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_FILE) return { message: "Files must be 10 MB or smaller.", fields: { [name]: ["Files must be 10 MB or smaller."] }, stamp: Date.now() };
      body.set(name, file);
    }
  }
  try {
    const { data: result } = await crmApi<{ data: { message: string } }>("/public/job-application", { method: "POST", body, authenticated: false });
    return { saved: true, message: result.message };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const fields: Record<string, string[]> = {};
      for (const [key, messages] of Object.entries(error.fields)) fields[key.startsWith("answers.") ? "answers" : key] = [...(fields[key.startsWith("answers.") ? "answers" : key] ?? []), ...messages];
      return { message: "Check the highlighted fields and try again.", fields, stamp: Date.now() };
    }
    if (error instanceof ApiError && error.status === 429) return { message: "Too many tries. Wait a minute and try again.", stamp: Date.now() };
    return { message: "Your application could not be sent. Try again.", stamp: Date.now() };
  }
}

export async function reviewJobApplication(id: number, _: ApplicationState, data: FormData): Promise<ApplicationState> {
  await requirePermission("hr.manage");
  const status = data.get("status"), rating = String(data.get("rating") ?? "");
  if (!Number.isSafeInteger(id) || !isStatus(status)) return { message: "Choose a status." };
  try {
    await crmApi(`/job-applications/${id}`, { method: "PATCH", body: { status, rating: rating ? Number(rating) : null, staff_notes: String(data.get("staff_notes") ?? "") } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again." };
    if (error instanceof ApiError && error.status === 404) return { message: "This application is no longer here." };
    return { message: "That didn't save. Try again." };
  }
  revalidatePath("/admin/applicants");
  revalidatePath(`/admin/applicants/${id}`);
  return { saved: true, message: "Saved.", stamp: Date.now() };
}

export async function deleteJobApplication(id: number, _: ApplicationState, data: FormData): Promise<ApplicationState> {
  await requirePermission("hr.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/job-applications/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch {
    return { message: "The application could not be deleted. Try again." };
  }
  revalidatePath("/admin/applicants");
  redirect("/admin/applicants");
}
