import type { Direction } from "./list-view";
import { parseCents, type SalesDocument, type SalesKind } from "./sales";
import { tagParam } from "./record-tags";

/** The Estimates, Invoices and Credit notes lists: what the address can hold and what the API takes. */
export const salesStates = {
  draft: "Draft", sent: "Sent", expired: "Expired", declined: "Declined", accepted: "Accepted", unpaid: "Unpaid", overdue: "Overdue", partial: "Partly paid", paid: "Paid",
  open: "Open", used: "Used", void: "Void", invoiced: "Invoiced", not_invoiced: "Not invoiced", recurring: "Repeating", unpaid_any: "Money owed",
} as const;
export type SalesStateName = keyof typeof salesStates;
export const stateTones: Record<SalesStateName, string> = {
  draft: "gray", sent: "blue", expired: "gold", declined: "red", accepted: "green", unpaid: "red", overdue: "gold", partial: "blue", paid: "green",
  open: "green", used: "blue", void: "gray", invoiced: "green", not_invoiced: "gray", recurring: "blue", unpaid_any: "red",
};
/** What the Status filter offers for each kind. */
export const kindStates: Record<SalesKind, SalesStateName[]> = {
  estimate: ["draft", "sent", "expired", "declined", "accepted", "invoiced", "not_invoiced", "void"],
  invoice: ["unpaid", "overdue", "partial", "paid", "unpaid_any", "draft", "recurring", "void"],
  credit_note: ["open", "used", "draft", "void"],
};
export const salesSorts = ["number", "title", "total", "tax", "balance", "issue_date", "due_date", "reference"] as const;
export type SalesSort = (typeof salesSorts)[number];

export type SalesFilters = {
  q: string; tag: string; state: string; year: string; customer: string; project: string; agent: string;
  issued_from: string; issued_to: string; due_from: string; due_to: string; value_min: string; value_max: string;
  sort?: SalesSort; dir?: Direction;
};
export type SalesSummary = {
  total: number; trash: number; states: { state: SalesStateName; count: number; total_cents: number }[];
  money: { outstanding_cents: number; past_due_cents: number; paid_cents: number } | null; years: number[];
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const dates = ["issued_from", "issued_to", "due_from", "due_to"] as const;
const amounts = ["value_min", "value_max"] as const;

export function readSalesFilters(kind: SalesKind, params: Params): SalesFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const sort = salesSorts.find((name) => name === one(params.sort));
  return {
    q: one(params.q).trim().slice(0, 100), tag: tagParam(one(params.tag)), state: kindStates[kind].find((state) => state === one(params.state)) ?? "",
    year: pick("year", /^(199\d|20\d\d)$/), customer: pick("customer", /^\d{1,15}$/), project: pick("project", /^\d{1,15}$/), agent: pick("agent", /^\d{1,15}$/),
    ...Object.fromEntries(dates.map((name) => [name, pick(name, /^\d{4}-\d{2}-\d{2}$/)])) as Record<(typeof dates)[number], string>,
    ...Object.fromEntries(amounts.map((name) => [name, parseCents(one(params[name]).trim()) ? one(params[name]).trim() : ""])) as Record<(typeof amounts)[number], string>,
    ...(sort ? { sort, dir: one(params.dir) === "asc" ? "asc" as const : "desc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const salesParams = (filters: Partial<SalesFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them. */
export function salesQuery(kind: SalesKind, filters: SalesFilters) {
  const { sort, dir, ...rest } = filters;
  const query = salesParams(rest);
  query.set("kind", kind);
  for (const name of amounts) if (filters[name]) query.set(name, String(parseCents(filters[name]) ?? 0));
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "desc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box shows itself. */
export const salesFiltersOn = (filters: SalesFilters) => [filters.state, filters.year, filters.tag, filters.agent, filters.customer, filters.project, filters.issued_from || filters.issued_to, filters.due_from || filters.due_to, filters.value_min || filters.value_max].filter(Boolean).length;

/** Where a document stands, in the words of the legacy lists. */
export function documentState(document: SalesDocument): SalesStateName {
  if (document.status !== "published") return document.status;
  if (document.kind === "invoice") return document.payment_status ?? "unpaid";
  if (document.kind === "credit_note") return (document.credit_left_cents ?? 0) > 0 ? "open" : "used";
  return document.answer ?? (document.converted_invoice ? "accepted" : document.expired ? "expired" : "sent");
}

export type PaymentRow = {
  id: number; amount_cents: number; paid_on: string; method: string; reference: string | null; note: string | null; recorded_by: string | null;
  invoice: { id: number; number: string; title: string } | null; customer: { id: number; name: string } | null;
};
export type PaymentFilters = { q: string; method: string; from: string; to: string; customer: string };
export function readPaymentFilters(params: Params, methods: string[]): PaymentFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  return { q: one(params.q).trim().slice(0, 100), method: methods.includes(one(params.method)) ? one(params.method) : "", from: pick("from", /^\d{4}-\d{2}-\d{2}$/), to: pick("to", /^\d{4}-\d{2}-\d{2}$/), customer: pick("customer", /^\d{1,15}$/) };
}
export const paymentParams = (filters: PaymentFilters) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
