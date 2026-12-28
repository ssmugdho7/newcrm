"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePermission, requireUser } from "./api";
import { maxChildren } from "./personal-details";

export type PersonalDetailsState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const day = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

/** Saves personal details: `member` null for your own profile, or a staff id for HR. */
export async function savePersonalDetails(member: number | null, _: PersonalDetailsState, data: FormData): Promise<PersonalDetailsState> {
  if (member === null) await requireUser("staff");
  else {
    await requirePermission("hr.manage");
    if (!Number.isSafeInteger(member) || member < 1) return { message: "Invalid team member." };
  }
  const names = data.getAll("child_name");
  const births = data.getAll("child_birth_date");
  const children = names.slice(0, maxChildren + 1).map((name, index) => ({
    name: typeof name === "string" && name.trim() ? name.trim() : null,
    birth_date: typeof births[index] === "string" ? day(births[index] as string) : null,
  })).filter((child) => child.name || child.birth_date);
  const revision = /^\d{1,9}$/.test(text(data, "revision")) ? Number(text(data, "revision")) : null;
  const body = {
    revision,
    birth_date: day(text(data, "birth_date")),
    marital_status: text(data, "marital_status") || null,
    children,
    facebook_url: text(data, "facebook_url") || null,
    linkedin_url: text(data, "linkedin_url") || null,
    instagram_url: text(data, "instagram_url") || null,
  };
  const path = member === null ? "/profile/personal-details" : `/team/${member}/personal-details`;
  try {
    await crmApi(path, { method: "PUT", body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "These details changed. Reload the page and try again." };
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
    return { message: "The details could not be saved. Try again." };
  }
  revalidatePath(member === null ? "/admin/profile" : `/admin/team/${member}`);
  return { saved: true, message: "Personal details saved." };
}
