import type { Direction } from "./list-view";
import { tagParam } from "./record-tags";
import { ticketPriorities, ticketStatuses, type Status } from "./support";

/** The Support tickets page for staff: its shortcuts, what the address can hold and what the API takes. */
export const ticketStates = { active: "Not closed", mine: "My tickets", unassigned: "Unassigned", merged: "Merged" } as const;
export type TicketState = keyof typeof ticketStates;
export const ticketSorts = ["number", "subject", "department", "service", "contact", "status", "priority", "last_reply", "created_at"] as const;
export type TicketSort = (typeof ticketSorts)[number];
export type TicketSummary = { total: number; statuses: Record<Status, number>; states: Record<TicketState, number> };

export type TicketFilters = {
  q: string; status: string; state: string; priority: string; department: string; service: string; member: string; customer: string; project: string; tag: string;
  from: string; to: string; sort?: TicketSort; dir?: Direction;
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const day = /^\d{4}-\d{2}-\d{2}$/, id = /^\d{1,15}$/;

export function readTicketFilters(params: Params): TicketFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const known = (name: string, list: object) => Object.hasOwn(list, one(params[name])) ? one(params[name]) : "";
  const sort = ticketSorts.find((name) => name === one(params.sort));
  return {
    q: one(params.q).trim().slice(0, 100), status: known("status", ticketStatuses), state: known("state", ticketStates), priority: known("priority", ticketPriorities),
    department: pick("department", id), service: pick("service", id), member: pick("member", id), customer: pick("customer", id), project: pick("project", id), tag: tagParam(one(params.tag)),
    from: pick("from", day), to: pick("to", day), ...(sort ? { sort, dir: one(params.dir) === "desc" ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const ticketParams = (filters: Partial<TicketFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them. */
export function ticketQuery({ sort, dir, ...rest }: TicketFilters) {
  const query = ticketParams(rest);
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box, the statuses and the shortcuts show themselves. */
export const ticketFiltersOn = (filters: TicketFilters) => [filters.priority, filters.department, filters.service, filters.member, filters.tag, filters.from || filters.to].filter(Boolean).length;
