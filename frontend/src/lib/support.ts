import type { Page } from "./crm";

export const ticketStatuses = {
  open: "Open",
  awaiting_customer: "Awaiting customer",
  closed: "Closed",
} as const;

export type Status = keyof typeof ticketStatuses;
export type Ticket = {
  id: number;
  subject: string;
  status: Status;
  updated_at: string;
  created_at: string;
  contact?: string | null;
  assigned_to?: number | null;
  assigned_name?: string | null;
};
export type Reply = {
  id: number;
  author: string;
  from_staff: boolean;
  message: string;
  created_at: string;
};
export type TicketDetail = { data: Ticket; replies: Reply[]; meta: Page<Ticket>["meta"] };
export type TicketActionState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };
export type TicketQuery = { page?: string | string[]; status?: string | string[] };

export function ticketPage(query: TicketQuery) {
  return typeof query.page === "string" && /^\d{1,6}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
}

export function ticketId(value: string) {
  if (!/^\d{1,16}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
