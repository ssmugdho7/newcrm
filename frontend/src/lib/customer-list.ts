import type { FieldColumn } from "./agreements";
import type { Direction } from "./list-view";
import { tagParam } from "./record-tags";

/** The Customers page: its groups of customers, what the address can hold and what the API takes. */
export const customerStates = { active: "Active", home: "Homes", business: "Businesses", past_due: "Past due", vip: "VIP", inactive: "Inactive" } as const;
export type CustomerState = keyof typeof customerStates;
/** Only for people who may see sales. */
export const moneyStates: CustomerState[] = ["past_due", "vip"];
export const customerKinds = { home: "Home", business: "Business" } as const;
export type CustomerKind = keyof typeof customerKinds;
/** What a customer has, for the filter. The second list needs the right to see sales. */
export const customerHas = { project: "A project", active_project: "A project that isn't finished", no_project: "No project", ticket: "A support ticket", no_contact: "No contact" } as const;
export const customerHasSales = {
  estimate: "An estimate", open_estimate: "An estimate waiting for an answer", invoice: "An invoice", unpaid_invoice: "An unpaid invoice", proposal: "A proposal", contract: "A contract",
} as const;
export const customerSorts = ["number", "name", "phone", "created_at", "balance", "billed"] as const;
export type CustomerSort = (typeof customerSorts)[number];

type Ref = { id: number; name: string };
export type CustomerRow = {
  id: number; name: string; phone: string | null; billing_address: string | null; service_address: string | null; website: string | null; kind: CustomerKind | null; active: boolean;
  source_lead_id: number | null; created_at: string | null; contacts_count?: number;
  primary_contact?: (Ref & { email: string | null; phone: string | null }) | null;
  billed_cents?: number; balance_cents?: number; tags?: string[]; fields?: Record<string, string>; groups?: Ref[]; managers?: Ref[];
};
export type CustomerFields = FieldColumn[];
export type CustomerSummary = {
  total: number; states: Partial<Record<CustomerState, number>>; contacts: number; contacts_with_portal: number; signed_in_today: number; active_projects: number;
  money: { billed_cents: number; balance_cents: number } | null;
};
export type CustomerOverview = { counts: Partial<Record<string, number>>; money: { billed_cents: number; paid_cents: number; balance_cents: number } | null; active_projects: number };

export type CustomerFilters = { q: string; tag: string; group: string; manager: string; state: string; has: string; place: string; created_from: string; created_to: string; sort?: CustomerSort; dir?: Direction };
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const id = /^\d{1,15}$/, day = /^\d{4}-\d{2}-\d{2}$/;

/** `viewer` turns the older "customers I manage" links (?manager=me) into that person. */
export function readCustomerFilters(params: Params, viewer: number, sales: boolean): CustomerFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const known = (name: string, list: object) => Object.hasOwn(list, one(params[name])) ? one(params[name]) : "";
  const state = known("state", customerStates);
  const sort = customerSorts.find((name) => name === one(params.sort) && (sales || !["balance", "billed"].includes(name)));
  return {
    q: one(params.q).trim().slice(0, 100), tag: tagParam(one(params.tag)), group: pick("group", id), manager: one(params.manager) === "me" ? String(viewer) : pick("manager", id),
    state: sales || !moneyStates.includes(state as CustomerState) ? state : "", has: known("has", sales ? { ...customerHas, ...customerHasSales } : customerHas),
    place: one(params.place).trim().slice(0, 100), created_from: pick("created_from", day), created_to: pick("created_to", day),
    ...(sort ? { sort, dir: one(params.dir) === "desc" ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const customerParams = (filters: Partial<CustomerFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them. */
export function customerQuery({ sort, dir, ...rest }: CustomerFilters) {
  const query = customerParams(rest);
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box and the buttons over the list show themselves. */
export const customerFiltersOn = (filters: CustomerFilters) => [filters.group, filters.manager, filters.tag, filters.has, filters.place, filters.created_from || filters.created_to].filter(Boolean).length;

/** Every contact of every customer. */
export const contactStates = { active: "Can use the portal", inactive: "No portal access", signed_in: "Has signed in", never: "Never signed in" } as const;
export const contactSorts = ["name", "email", "customer", "last_login_at", "created_at"] as const;
export type ContactSort = (typeof contactSorts)[number];
export type ContactRow = {
  id: number; name: string; email: string | null; phone: string | null; title: string | null; portal_enabled: boolean; last_login_at: string | null; primary?: boolean;
  customer: Ref & { active: boolean };
};
export type ContactFilters = { q: string; state: string; customer: string; sort?: ContactSort; dir?: Direction };
export function readContactFilters(params: Params): ContactFilters {
  const sort = contactSorts.find((name) => name === one(params.sort));
  return {
    q: one(params.q).trim().slice(0, 100), state: Object.hasOwn(contactStates, one(params.state)) ? one(params.state) : "", customer: id.test(one(params.customer)) ? one(params.customer) : "",
    ...(sort ? { sort, dir: one(params.dir) === "desc" ? "desc" as const : "asc" as const } : {}),
  };
}
export const contactParams = (filters: Partial<ContactFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);
export function contactQuery({ sort, dir, ...rest }: ContactFilters) {
  const query = contactParams(rest);
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  return query;
}

/** wa.me takes digits with the country code; a 10-digit number is a US one. */
export function whatsappHref(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D+/g, "");
  return digits.length === 10 ? `https://wa.me/1${digits}` : digits.length > 10 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}
