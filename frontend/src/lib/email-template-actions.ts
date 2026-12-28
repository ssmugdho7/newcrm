"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requireAdmin } from "./api";
import { emailLocale, templateKey, type EmailLocale, type EmailPreview } from "./email-templates";

export type TemplateState = { saved?: boolean; message?: string; fields?: Record<string, string[]>; preview?: EmailPreview };

function failure(error: unknown): TemplateState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the wording and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "Only administrators can change email wording." };
  if (error instanceof ApiError && error.status === 404) return { message: "This email is no longer available. Refresh the page." };
  return { message: "That didn't work. Try again." };
}

/** One form, two buttons: "Preview" shows the email with sample values; "Save" stores the wording. */
export async function saveEmailTemplate(key: string, lang: EmailLocale, _state: TemplateState, form: FormData): Promise<TemplateState> {
  await requireAdmin();
  const safe = templateKey(key);
  if (!safe) return { message: "This email is no longer available. Refresh the page." };
  const locale = emailLocale(lang);
  const body = { locale, subject: String(form.get("subject") ?? ""), body: String(form.get("body") ?? "") };
  try {
    if (form.get("intent") === "preview") {
      const result = await crmApi<{ data: EmailPreview }>(`/email-templates/${safe}/preview`, { method: "POST", body });
      return { preview: result.data };
    }
    await crmApi(`/email-templates/${safe}`, { method: "PUT", body });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/email-templates", "layout");
  redirect(`/admin/email-templates/${safe}?done=saved${locale === "es" ? "&lang=es" : ""}`);
}

export async function resetEmailTemplate(key: string, lang: EmailLocale, _state: TemplateState, form: FormData): Promise<TemplateState> {
  await requireAdmin();
  const safe = templateKey(key);
  if (!safe) return { message: "This email is no longer available. Refresh the page." };
  try {
    await crmApi(`/email-templates/${safe}`, { method: "DELETE", body: { locale: emailLocale(lang), confirmation: String(form.get("confirmation") ?? "") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/email-templates", "layout");
  redirect(`/admin/email-templates/${safe}?done=reset${emailLocale(lang) === "es" ? "&lang=es" : ""}`);
}
