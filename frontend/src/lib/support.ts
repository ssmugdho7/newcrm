import type { Page } from "./crm";

export const ticketStatuses = {
  open: "Open",
  in_progress: "In progress",
  awaiting_customer: "Answered",
  on_hold: "On hold",
  closed: "Closed",
} as const;

export const ticketPriorities = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
} as const;

type Named = { id: number; name: string };
export type Status = keyof typeof ticketStatuses;
export type Priority = keyof typeof ticketPriorities;
export type Attachment = { id: number; name: string; size: number };
export type SupportContact = { id: number; name: string; email: string | null; account: string | null; customer_account_id: number };
/** Up to 5 files per message, 10 MB together (the Server Action body limit). */
export const attachmentLimits = { files: 5, bytes: 10 * 1024 * 1024 };
export type Ticket = {
  id: number;
  subject: string;
  status: Status;
  priority: Priority;
  attachments?: Attachment[];
  updated_at: string;
  created_at: string;
  contact?: string | null;
  assigned_to?: number | null;
  assigned_name?: string | null;
  assignees?: { id: number; name: string }[];
  department?: Named | null;
  /** What this ticket became part of. */
  merged_into?: { id: number; subject: string } | null;
};
/** What staff see in the list on top of that. */
export type TicketRow = Ticket & {
  contact: string | null; contact_email: string | null; /** Somebody without a contact record, who gets answers by email. */ guest: boolean;
  customer: Named | null; service: Named | null; project: Named | null; last_reply_at: string | null; merged: boolean; tags: string[]; assignees: Named[];
};
export type OtherTicket = { id: number; subject: string; status: Status; updated_at: string; merged_here: boolean; merged: boolean };
export type StaffTicket = Omit<TicketRow, "tags"> & { contact_id: number | null; cc: string[]; can_manage: boolean; other_tickets: OtherTicket[] };
export type SupportService = Named & { tickets_count: number };
export type DepartmentOption = { id: number; name: string };
export type DepartmentMail = {
  enabled: boolean; host: string | null; port: number | null; encryption: "ssl" | "starttls" | "none" | null; username: string | null;
  folder: string | null; delete_after_import: boolean; password_set: boolean; checked_at: string | null; error: string | null;
};
export type Department = DepartmentOption & { email: string | null; hidden_from_customers: boolean; members: { id: number; name: string }[]; tickets_count: number; mail?: DepartmentMail | null };
export type Reply = {
  id: number;
  author: string;
  from_staff: boolean;
  message: string;
  created_at: string;
  attachments?: Attachment[];
};
export type TicketDetail = { data: Ticket; replies: Reply[]; meta: Page<Ticket>["meta"] };
export type TicketActionState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };
export type TicketQuery = { page?: string | string[]; status?: string | string[]; priority?: string | string[]; };

export function ticketPage(query: TicketQuery) {
  return typeof query.page === "string" && /^\d{1,6}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
}

export function ticketId(value: string) {
  if (!/^\d{1,16}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
