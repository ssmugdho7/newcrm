/** Saved ticket replies (legacy "predefined replies"). Plain text, like ticket replies. */
export type SavedReply = { id: number; name: string; message: string; updated_at: string | null };
export type SavedReplyPage = { data: SavedReply[]; meta: { current_page: number; last_page: number; total: number }; can_manage: boolean };
export type SavedReplyState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

/** What the reply is about, used to fill the legacy merge fields when a reply is inserted. */
export type ReplyContext = { contact?: string | null; subject: string; ticketId?: number; company?: string | null; signature: string };

/**
 * Fills the merge fields legacy replies use ({contact_firstname} appears in about 230 of them).
 * Unknown fields stay as they are, so staff see and fix them before sending.
 */
export function fillMergeFields(text: string, context: ReplyContext) {
  const [first = "", ...rest] = (context.contact ?? "").trim().split(/\s+/);
  const values: Record<string, string> = {
    contact_firstname: first, contact_lastname: rest.join(" "), client_company: context.company ?? "",
    ticket_subject: context.subject, ticket_id: String(context.ticketId ?? ""), email_signature: context.signature, staff_firstname: context.signature.split(/\s+/)[0] ?? "",
  };
  return text.replace(/\{([a-z_]+)\}/g, (match, field: string) => field in values && values[field] !== "" ? values[field] : match);
}
