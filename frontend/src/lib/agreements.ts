import { intlLocale, type Locale } from "./i18n";
import type { SalesItem, SalesKind, TaxRow } from "./sales";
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
  /** The text as written, with its fields. `content` is what the customer reads once it is sent. */
  source?: string; version?: string; editable?: boolean; asks_initials?: boolean; initials_image?: string | null;
  type?: { id: number; name: string } | null; project?: { id: number; name: string } | null; description?: string | null;
  hidden_from_customer?: boolean; marked_signed_at?: string | null; marked_signed_by?: string | null;
  /** Who works on it, and whether only they (and administrators) may open it. */
  assignees?: NamedRef[]; restricted?: boolean;
  /** Attachments the customer reads with the text. */
  exhibits?: Exhibit[];
  /** Values of the company's own fields, by field id, when the list shows them as columns. */
  fields?: Record<string, string>;
  tags?: string[]; created_at?: string;
  /** Proposals only. With items, value_cents is what they come to. */
  items?: SalesItem[] | null; subtotal_cents?: number; discount_cents?: number; discount_percent_bp?: number | null; tax_basis_points?: number; tax_cents?: number; taxes?: TaxRow[]; adjustment_cents?: number;
  /** The text doesn't show the items itself, so they go under it. */
  items_below?: boolean;
  proposal_date?: string | null; to?: Recipient; to_name?: string | null; allow_comments?: boolean;
  /** Where a sent proposal stands. Only staff get it. */
  stage?: "open" | "revised" | null; assigned_to?: { id: number; name: string } | null;
  /** The estimate or invoice it became. */
  document?: { id: number; kind: "estimate" | "invoice"; number: string } | null;
};
export type Recipient = { name: string | null; email: string | null; phone: string | null; address: string | null };

/** Where staff open contracts and proposals. */
export const agreementBase: Record<AgreementKind, string> = { contract: "/admin/contracts", proposal: "/admin/proposals" };
export const agreementHref = (agreement: { kind: AgreementKind; id: number }) => `${agreementBase[agreement.kind]}/${agreement.id}`;

export type NamedRef = { id: number; name: string };
export type AgreementContact = { id: number; name: string; email: string; usual: boolean };
export type AgreementOptions = { types: NamedRef[]; projects: NamedRef[]; contacts: AgreementContact[]; /** Contracts: who can be assigned. */ staff?: NamedRef[]; /** Proposals: who can be in charge, and the customer's or lead's own details. */ team?: NamedRef[]; recipient?: Recipient | null };
export type Exhibit = { id: number; name: string; label: FileLabel; size: number; link_url: string | null };
export type Milestone = { id: number; name: string; due_on: string | null; amount_cents: number | null; notes: string | null; completed_at: string | null; completed_by: string | null };
export type ContractDocument = { id: number; kind: SalesKind; number: string; title: string; status: "draft" | "published" | "void"; total_cents: number; paid_cents: number; issue_date: string | null; due_date: string | null };
export type ContractDocuments = { data: ContractDocument[]; meta: { value_cents: number; invoiced_cents: number; paid_cents: number; left_cents: number; others: ContractDocument[] } };
/** What an attachment of a contract or proposal is. */
export const fileLabels = { exhibit: "Exhibit", warranty: "Warranty", photos: "Photos", insurance: "Insurance", permit: "Permit", other: "Other document" } as const;
export type FileLabel = keyof typeof fileLabels;
/** What a field in the text says right now, and where that comes from. */
export type LiveField = { label: string; value: string; field: number | null; on: "contract" | "proposal" | "customer" | null };
export type LiveFields = Record<string, LiveField>;
export type AgreementRenewal = {
  id: number; old_starts_on: string | null; old_ends_on: string | null; old_value_cents: number;
  new_starts_on: string | null; new_ends_on: string | null; new_value_cents: number; signature_kept: boolean; by: string | null; created_at: string;
};
export type ContractSummary = {
  counts: Record<"active" | "expired" | "expiring" | "recent" | "waiting" | "signed" | "trash", number>;
  types: { id: number | null; name: string | null; count: number; value_cents: number }[];
};
export type FieldColumn = { id: number; name: string; type: string };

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
