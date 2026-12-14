import { intlLocale, type Locale } from "./i18n";
export type AgreementKind = "contract" | "proposal";
/** "text": paragraphs of plain text. "html": formatted, cleaned by the API before it is stored. */
export type ContentFormat = "text" | "html";
export type AgreementStatus = "draft" | "sent" | "accepted" | "declined" | "void";
export type Agreement = {
  id: number; kind: AgreementKind; number: string; status: AgreementStatus; title: string; content?: string; content_format?: ContentFormat; value_cents: number;
  starts_on: string | null; ends_on: string | null; valid_until: string | null; expired: boolean; can_answer: boolean;
  sent_at: string | null; accepted_at: string | null; declined_at: string | null;
  signer_name?: string | null; signature?: string | null;
  customer?: { id: number; name: string } | null; lead?: { id: number; name: string } | null;
  revision?: number; created_by?: string | null; signer_email?: string | null; signer_ip?: string | null;
  voided_at?: string | null; last_emailed_at?: string | null; public_path?: string;
};

export const agreementKinds: Record<AgreementKind, string> = { contract: "Contract", proposal: "Proposal" };
export const agreementStatuses: Record<AgreementStatus, string> = { draft: "Draft", sent: "Awaiting signature", accepted: "Accepted", declined: "Declined", void: "Void" };
export const agreementTone: Record<AgreementStatus, string> = { draft: "pill-new", sent: "pill-open", accepted: "pill-won", declined: "pill-lost", void: "pill-closed" };

export type AgreementComment = { id: number; body: string; author: string; from_customer: boolean; created_at: string; can_delete: boolean };

export function commentTime(iso: string, locale: Locale = "en") {
  return new Intl.DateTimeFormat(intlLocale(locale), { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(iso));
}

export type AgreementTemplate = { id: number; kind: AgreementKind; name: string; excerpt: string; content: string | null; content_format: ContentFormat; updated_at: string | null; updated_by: string | null };
export type MergeField = { key: string; label: string };

/** A template id from a URL segment, or null. */
export function templateId(value: unknown) {
  return typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : null;
}
