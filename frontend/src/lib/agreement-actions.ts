"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, crmApi, getT, requirePermission, requirePortal } from "./api";
import { parseCents } from "./sales";
import type { Agreement, AgreementKind } from "./agreements";

export type AgreementState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };
export type AnswerState = AgreementState;

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const day = (data: FormData, name: string) => /^\d{4}-\d{2}-\d{2}$/.test(text(data, name)) ? text(data, name) : null;

function failure(error: unknown, fallback = "The change could not be saved. Try again."): AgreementState {
  if (error instanceof ApiError && error.status === 409) return { message: "This changed or can't do that right now. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to contracts and proposals." };
  if (error instanceof ApiError && error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
  return { message: fallback };
}

function refresh(id?: number) {
  for (const path of ["/admin/agreements", "/portal/agreements", "/admin/trash"]) revalidatePath(path);
  if (id) {
    revalidatePath(`/admin/agreements/${id}`);
    revalidatePath(`/portal/agreements/${id}`);
  }
}

export async function saveAgreement(id: number | null, _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  const valueText = text(data, "value");
  const value = valueText ? parseCents(valueText) : 0;
  if (value === null) return { message: "Enter the value as an amount, like 12500 or 12500.00.", fields: { value_cents: ["Enter an amount, like 12500.00."] } };
  const customer = Number(text(data, "customer")) || null;
  const lead = Number(text(data, "lead")) || null;
  let result: { data: Agreement };
  try {
    result = await crmApi(id ? `/agreements/${id}` : "/agreements", {
      method: id ? "PATCH" : "POST",
      body: {
        title: text(data, "title"), content: data.get("content"), content_format: data.get("content_format") === "html" ? "html" : "text", value_cents: value,
        customer_account_id: customer, lead_id: customer ? null : lead,
        starts_on: day(data, "starts_on"), ends_on: day(data, "ends_on"), valid_until: day(data, "valid_until"),
        ...(id ? { revision: Number(data.get("revision")) } : { kind: text(data, "kind") }),
      },
    });
  } catch (error) { return failure(error); }
  refresh(result.data.id);
  if (!id) redirect(`/admin/agreements/${result.data.id}`);
  return { saved: true, message: "Draft saved." };
}

export async function changeAgreement(id: number, revision: number, operation: "send" | "void" | "delete", _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  if (operation === "delete" && data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    if (operation === "delete") await crmApi(`/agreements/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
    else await crmApi(`/agreements/${id}/transition`, { method: "POST", body: { revision, action: operation, notify: operation === "send" && data.get("notify") === "on" } });
  } catch (error) { return failure(error); }
  refresh(id);
  if (operation === "delete") redirect("/admin/agreements");
  return { saved: true };
}

/** Administrators only: take the signature off an accepted agreement so it can be changed and signed again. */
export async function clearAgreementSignature(id: number, revision: number, _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/agreements/${id}/clear-signature`, { method: "POST", body: { revision, confirmation: "DELETE" } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return { message: "Only administrators can clear a signature." };
    return failure(error);
  }
  refresh(id);
  return { saved: true };
}

export async function emailAgreement(id: number): Promise<AgreementState> {
  await requirePermission("sales.manage");
  let result: { data: { sent: number } };
  try {
    result = await crmApi(`/agreements/${id}/send`, { method: "POST" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "Nobody can receive it. Check the contacts' portal rights, or the lead's email." };
    return failure(error);
  }
  refresh(id);
  return { saved: true, message: (await getT())(result.data.sent === 1 ? "Emailed to {count} person." : "Emailed to {count} people.", { count: result.data.sent }) };
}

function answerBody(data: FormData) {
  const decision = text(data, "decision") === "decline" ? "decline" : "accept";
  return decision === "accept"
    ? { decision, name: text(data, "name"), email: text(data, "email") || null, signature: text(data, "signature"), agree: data.get("agree") === "on" }
    : { decision, email: text(data, "email") || null };
}

function answered(data: FormData): AnswerState {
  return { saved: true, message: text(data, "decision") === "decline" ? "Thanks. We let the team know you declined." : "Signed. Thank you! A copy stays on this page." };
}

export async function answerPortalAgreement(id: number, _: AnswerState, data: FormData): Promise<AnswerState> {
  await requirePortal("contracts", "proposals");
  try {
    await crmApi(`/portal/agreements/${id}/answer`, { method: "POST", body: answerBody(data) });
  } catch (error) { return failure(error, "We couldn't save your answer. Try again."); }
  refresh(id);
  return answered(data);
}

export async function answerPublicAgreement(kind: AgreementKind, id: number, hash: string, _: AnswerState, data: FormData): Promise<AnswerState> {
  if (!["contract", "proposal"].includes(kind) || !Number.isSafeInteger(id) || !/^[A-Za-z0-9]{8,64}$/.test(hash)) return { message: "This link is not valid." };
  try {
    await crmApi(`/public/agreements/${kind}/${id}/${hash}/answer`, { method: "POST", body: answerBody(data), authenticated: false });
  } catch (error) { return failure(error, "We couldn't save your answer. Try again."); }
  revalidatePath(`/${kind}/${id}/${hash}`);
  return answered(data);
}

export type CommentState = AgreementState;
const commentBody = (data: FormData) => ({ body: text(data, "body") });

export async function addAgreementComment(id: number, _: CommentState, data: FormData): Promise<CommentState> {
  await requirePermission("sales.manage");
  try {
    await crmApi(`/agreements/${id}/comments`, { method: "POST", body: commentBody(data) });
  } catch (error) { return failure(error, "The comment could not be sent. Try again."); }
  revalidatePath(`/admin/agreements/${id}`);
  return { saved: true };
}

export async function deleteAgreementComment(id: number, comment: number, _: CommentState, data: FormData): Promise<CommentState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/agreement-comments/${comment}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The comment could not be deleted. Try again."); }
  revalidatePath(`/admin/agreements/${id}`);
  return { saved: true };
}

export async function addPortalAgreementComment(id: number, _: CommentState, data: FormData): Promise<CommentState> {
  await requirePortal("contracts", "proposals");
  try {
    await crmApi(`/portal/agreements/${id}/comments`, { method: "POST", body: commentBody(data) });
  } catch (error) { return failure(error, "We couldn't send your comment. Try again."); }
  revalidatePath(`/portal/agreements/${id}`);
  return { saved: true };
}

export async function addPublicAgreementComment(kind: AgreementKind, id: number, hash: string, _: CommentState, data: FormData): Promise<CommentState> {
  if (!["contract", "proposal"].includes(kind) || !Number.isSafeInteger(id) || !/^[A-Za-z0-9]{8,64}$/.test(hash)) return { message: "This link is not valid." };
  try {
    await crmApi(`/public/agreements/${kind}/${id}/${hash}/comments`, { method: "POST", body: { ...commentBody(data), name: text(data, "author") || null }, authenticated: false });
  } catch (error) { return failure(error, "We couldn't send your comment. Try again."); }
  revalidatePath(`/${kind}/${id}/${hash}`);
  return { saved: true };
}
