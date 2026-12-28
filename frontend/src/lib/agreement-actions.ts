"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requirePermission, requirePortal } from "./api";
import { readMailForm } from "./mail-form";
import { linesTotal, readLines } from "./line-items";
import type { BoardState } from "./proposal-list";
import { parseCents, salesBase } from "./sales";
import type { Page } from "./crm";
import { agreementBase, type Agreement, type AgreementKind, type AgreementOptions, type LiveFields, type NamedRef } from "./agreements";

export type AgreementState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };
export type AnswerState = AgreementState;

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const day = (data: FormData, name: string) => /^\d{4}-\d{2}-\d{2}$/.test(text(data, name)) ? text(data, name) : null;

function failure(error: unknown, fallback = "The change could not be saved. Try again."): AgreementState {
  // The API says why, such as "Write the text before sending it."
  if (error instanceof ApiError && error.status === 409) return { message: error.reason || "This changed or can't do that right now. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to contracts and proposals." };
  if (error instanceof ApiError && error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
  return { message: fallback };
}

function refresh(id?: number) {
  for (const path of ["/admin/contracts", "/admin/proposals", "/portal/agreements", "/admin/trash"]) revalidatePath(path);
  if (id) {
    for (const path of ["/admin/contracts", "/admin/proposals", "/portal/agreements"]) revalidatePath(`${path}/${id}`);
  }
}

/** The private description's box. The lines of a proposal use "description" for what each one is. */
const privateText: Record<AgreementKind, string> = { contract: "description", proposal: "about" };

/** What only a proposal has: its lines, its date and who it is written to. */
const proposalValues = (data: FormData) => ({
  proposal_date: day(data, "proposal_date"), assigned_to: Number(text(data, "assigned_to")) || null,
  to_name: text(data, "to_name") || null, to_email: text(data, "to_email") || null, to_phone: text(data, "to_phone") || null, to_address: text(data, "to_address") || null,
});

const fieldValues = (data: FormData): Record<string, string | string[]> => {
  try {
    const parsed: unknown = JSON.parse(text(data, "custom_fields") || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, string | string[]> : {};
  } catch { return {}; }
};

/** Saves the whole form: the details, the company's own fields and the text. Once signed, only what isn't part of what was signed. */
export async function saveAgreement(kind: AgreementKind, agreement: { id: number; editable: boolean } | null, data: FormData): Promise<AgreementState & { id?: number }> {
  await requirePermission("sales.manage");
  const valueText = text(data, "value");
  const value = valueText ? parseCents(valueText) : 0;
  if (value === null) return { message: "Enter the value as an amount, like 12500 or 12500.00.", fields: { value_cents: ["Enter an amount, like 12500.00."] } };
  const customer = Number(text(data, "customer")) || null;
  const lead = Number(text(data, "lead")) || null;
  if (!customer && !(lead && kind === "proposal") && agreement?.editable !== false) return { message: kind === "contract" ? "Choose the customer." : "Choose a customer or a lead.", fields: { customer_account_id: ["Choose who it is for."] } };
  const inside = {
    project_id: Number(text(data, "project")) || null, description: text(data, privateText[kind]) || null, hidden_from_customer: data.get("hidden_from_customer") === "on",
    ...(kind === "contract" ? { contract_type_id: Number(text(data, "type")) || null } : { assigned_to: Number(text(data, "assigned_to")) || null, allow_comments: data.get("allow_comments") === "on" }),
    ...(data.has("team") ? { assignee_ids: data.getAll("assignee_ids").map(Number).filter(Boolean), restricted: data.get("restricted") === "on" } : {}),
  };
  const custom = fieldValues(data);
  try {
    if (agreement && !agreement.editable) {
      await crmApi(`/agreements/${agreement.id}/details`, { method: "PATCH", body: inside });
      if (Object.keys(custom).length) await crmApi("/custom-field-values", { method: "PUT", body: { record_type: kind, record_id: agreement.id, values: custom } });
      refresh(agreement.id);
      return { saved: true, id: agreement.id, message: "Saved." };
    }
    const lines = kind === "proposal" ? readLines(data) : null;
    if (lines && "message" in lines) return lines;
    const result = await crmApi<{ data: Agreement }>(agreement ? `/agreements/${agreement.id}` : "/agreements", {
      method: agreement ? "PATCH" : "POST",
      body: {
        ...inside, title: text(data, "title"), content: data.get("content") ?? "", content_format: data.get("content_format") === "text" ? "text" : "html", value_cents: value,
        customer_account_id: customer, lead_id: customer ? null : lead,
        starts_on: day(data, "starts_on"), ends_on: day(data, "ends_on"), valid_until: day(data, "valid_until"),
        ...(lines ? { ...lines, ...proposalValues(data) } : {}),
        ...(Object.keys(custom).length ? { custom_fields: custom } : {}),
        ...(agreement ? { revision: Number(data.get("revision")) } : { kind }),
      },
    });
    refresh(result.data.id);
    return { saved: true, id: result.data.id, message: "Saved." };
  } catch (error) { return failure(error); }
}

/** What the fields in the text say with the form as it stands, before anything is saved. */
export async function liveFields(kind: AgreementKind, id: number | null, data: FormData): Promise<LiveFields | null> {
  await requirePermission("sales.manage");
  const lines = kind === "proposal" ? readLines(data) : null;
  const totals = lines && !("message" in lines) && lines.items.length ? linesTotal(lines) : null;
  try {
    const result = await crmApi<{ data: LiveFields }>("/contracts/live-fields", { method: "POST", body: {
      id, kind, customer_account_id: Number(text(data, "customer")) || null, lead_id: Number(text(data, "lead")) || null,
      title: text(data, "title").slice(0, 180), description: text(data, privateText[kind]).slice(0, 10000) || null, value_cents: totals?.total ?? parseCents(text(data, "value") || "0") ?? 0,
      ...(kind === "proposal" ? { ...proposalValues(data), item_count: lines && "items" in lines ? lines.items.length : 0, subtotal_cents: totals?.subtotal ?? 0 } : {}),
      contract_type_id: Number(text(data, "type")) || null, project_id: Number(text(data, "project")) || null,
      starts_on: day(data, "starts_on"), ends_on: day(data, "ends_on"), valid_until: day(data, "valid_until"), custom_fields: fieldValues(data),
    } });
    // "Contract field: Down payment" is how the list of fields tells them apart; here its own name says enough.
    return Object.fromEntries(Object.entries(result.data).map(([name, field]) => [name, field.field ? { ...field, label: field.label.replace(/^[^:]*: /, "") } : field]));
  } catch { return null; }
}

export type Party = { type: "customer" | "lead"; id: number; name: string };

/** Customers (and leads, for proposals) whose name matches, for the search box on the form. */
export async function findParties(kind: AgreementKind, query: string): Promise<Party[] | null> {
  await requirePermission("sales.manage");
  const params = new URLSearchParams({ q: query.trim().slice(0, 100) });
  try {
    const [customers, leads] = await Promise.all([
      crmApi<Page<NamedRef>>(`/customers?${params}`),
      kind === "proposal" ? crmApi<Page<NamedRef>>(`/leads?${params}`).catch(() => null) : null,
    ]);
    const list = (type: Party["type"], rows: NamedRef[]) => rows.slice(0, 20).map(({ id, name }): Party => ({ type, id, name }));
    return [...list("customer", customers.data), ...list("lead", leads?.data ?? [])];
  } catch { return null; }
}

/** The contract types, and the projects and contacts of one customer. */
export async function agreementOptions(kind: AgreementKind, party: Pick<Party, "type" | "id"> | null): Promise<AgreementOptions> {
  await requirePermission("sales.manage");
  const params = new URLSearchParams({ kind, ...(party ? { [party.type]: String(party.id) } : {}) });
  return crmApi<{ data: AgreementOptions }>(`/contracts/options?${params}`).then((result) => result.data).catch(() => ({ types: [], projects: [], contacts: [] }));
}

export async function saveContractType(id: number | null, name: string): Promise<AgreementState & { type?: NamedRef }> {
  await requirePermission("sales.manage");
  try {
    const { data } = await crmApi<{ data: NamedRef }>(id ? `/contract-types/${id}` : "/contract-types", { method: id ? "PATCH" : "POST", body: { name: name.trim() } });
    revalidatePath("/admin/contracts", "layout");
    return { saved: true, type: data };
  } catch (error) { return failure(error); }
}

export async function deleteContractType(id: number, _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/contract-types/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error); }
  revalidatePath("/admin/contracts", "layout");
  return { saved: true };
}

/** Moves without an email: mark as sent, back to draft, declined, or withdrawn. */
export async function moveAgreement(id: number, revision: number, action: "send" | "draft" | "decline" | "void"): Promise<AgreementState> {
  await requirePermission("sales.manage");
  try {
    await crmApi(`/agreements/${id}/transition`, { method: "POST", body: { revision, action, notify: false } });
  } catch (error) { return failure(error); }
  refresh(id);
  return { saved: true };
}

/** Moves a proposal between the columns of the board, without an email. */
export async function moveProposal(id: number, revision: number, state: BoardState): Promise<AgreementState & { revision?: number }> {
  await requirePermission("sales.manage");
  try {
    const { data } = await crmApi<{ data: { revision: number } }>(`/proposals/${id}/state`, { method: "POST", body: { revision, state } });
    refresh(id);
    return { saved: true, revision: data.revision };
  } catch (error) { return failure(error); }
}

/** Makes a draft estimate or invoice with the proposal's lines, and says where it is. */
export async function convertProposal(id: number, to: "estimate" | "invoice"): Promise<AgreementState & { document?: number }> {
  await requirePermission("sales.manage");
  try {
    const { data } = await crmApi<{ data: { id: number } }>(`/proposals/${id}/convert`, { method: "POST", body: { to } });
    refresh(id);
    revalidatePath(salesBase[to]);
    return { saved: true, document: data.id };
  } catch (error) { return failure(error); }
}

export async function markAgreementSigned(id: number, revision: number, signed: boolean): Promise<AgreementState> {
  await requirePermission("sales.manage");
  try {
    await crmApi(`/agreements/${id}/mark-signed`, { method: "POST", body: { revision, signed } });
  } catch (error) { return failure(error); }
  refresh(id);
  return { saved: true };
}

export async function copyAgreement(id: number): Promise<AgreementState & { id?: number }> {
  await requirePermission("sales.manage");
  try {
    const { data } = await crmApi<{ data: { id: number } }>(`/agreements/${id}/copy`, { method: "POST" });
    refresh(data.id);
    return { saved: true, id: data.id };
  } catch (error) { return failure(error); }
}

/** The signing form on the preview for staff: nothing is signed or saved there. */
export async function previewAnswer(): Promise<AnswerState> {
  return { message: "This is a preview. Send it to the customer to have it signed." };
}

/** Sends it to the chosen people. A draft becomes "awaiting signature" first. */
export async function sendAgreement(id: number, revision: number, draft: boolean, _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  const t = await getT();
  const { missing, contacts, body: mail } = readMailForm(data);
  if (missing) return { message: "Choose at least one person." };
  try {
    if (draft) await crmApi(`/agreements/${id}/transition`, { method: "POST", body: { revision, action: "send", notify: true, ...mail } });
    else await crmApi(`/agreements/${id}/send`, { method: "POST", body: mail });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && !draft) return { message: "Nobody can receive it. Check the contacts' portal rights, or the lead's email." };
    return failure(error);
  }
  refresh(id);
  return { saved: true, message: contacts.length > 1 ? t("Emailed to {count} people.", { count: contacts.length }) : t("Emailed.") };
}

export async function renewAgreement(id: number, revision: number, _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  const value = parseCents(text(data, "value") || "0");
  if (value === null) return { message: "Enter the value as an amount, like 12500 or 12500.00." };
  try {
    await crmApi(`/agreements/${id}/renewals`, { method: "POST", body: { revision, starts_on: day(data, "starts_on"), ends_on: day(data, "ends_on"), value_cents: value, keep_signature: data.get("keep_signature") === "on" } });
  } catch (error) { return failure(error); }
  refresh(id);
  return { saved: true, message: "Contract renewed." };
}

export async function undoRenewal(id: number, renewal: number, _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/agreements/${id}/renewals/${renewal}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error); }
  refresh(id);
  return { saved: true };
}

/** Moves the ticked rows to Trash, one by one, and says which ones had to stay. */
export async function deleteAgreements(rows: { id: number; revision: number }[], _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  let kept = 0;
  for (const { id, revision } of rows.slice(0, 500)) {
    try {
      await crmApi(`/agreements/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
    } catch { kept += 1; }
  }
  refresh();
  if (kept) return { message: (await getT())(kept === 1 ? "1 was kept. Signed ones can't be deleted, only withdrawn." : "{count} were kept. Signed ones can't be deleted, only withdrawn.", { count: kept }) };
  return { saved: true };
}

export async function deleteAgreement(kind: AgreementKind, id: number, revision: number, _: AgreementState, data: FormData): Promise<AgreementState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/agreements/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
  } catch (error) { return failure(error); }
  refresh(id);
  redirect(agreementBase[kind]);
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

function answerBody(data: FormData) {
  const decision = text(data, "decision") === "decline" ? "decline" : "accept";
  return decision === "accept"
    ? { decision, name: text(data, "name"), email: text(data, "email") || null, signature: text(data, "signature"), initials: text(data, "initials") || null, initials_image: text(data, "initials_image") || null, version: text(data, "version") || null, agree: data.get("agree") === "on" }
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
  refresh(id);
  return { saved: true };
}

export async function deleteAgreementComment(id: number, comment: number, _: CommentState, data: FormData): Promise<CommentState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/agreement-comments/${comment}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The comment could not be deleted. Try again."); }
  refresh(id);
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
