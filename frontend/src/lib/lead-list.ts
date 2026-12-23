import type { FieldColumn } from "./agreements";
import type { Direction } from "./list-view";
import { tagParam } from "./record-tags";

/** The Leads page: its shortcuts, what the address can hold and what the API takes. */
export const leadStates = { current: "Current leads", mine: "My leads", unassigned: "Unassigned", cold: "No contact in 2 weeks", public: "Public", won: "Won", lost: "Lost", junk: "Junk" } as const;
export type LeadState = keyof typeof leadStates;
export const leadSorts = ["number", "name", "company", "email", "phone", "value", "status", "source", "last_contacted_at", "created_at"] as const;
export type LeadSort = (typeof leadSorts)[number];
export type LeadFields = FieldColumn[];
export type LeadSummary = { total: number; states: Record<LeadState, number>; statuses: { key: string; count: number; value_cents: number }[]; tags: string[] };

export type LeadFilters = {
  q: string; status: string; source: string; state: string; member: string; tag: string; place: string; value_from: string; value_to: string;
  created_from: string; created_to: string; contacted_from: string; contacted_to: string; assigned_from: string; assigned_to: string; sort?: LeadSort; dir?: Direction;
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const day = /^\d{4}-\d{2}-\d{2}$/, key = /^[a-z0-9_]{1,40}$/, dollars = /^\d{1,9}(\.\d{1,2})?$/;

export function readLeadFilters(params: Params): LeadFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const sort = leadSorts.find((name) => name === one(params.sort));
  return {
    q: one(params.q).trim().slice(0, 150), status: pick("status", key), source: pick("source", key), state: Object.hasOwn(leadStates, one(params.state)) ? one(params.state) : "",
    member: pick("member", /^\d{1,15}$/), tag: tagParam(one(params.tag)), place: one(params.place).trim().slice(0, 100), value_from: pick("value_from", dollars), value_to: pick("value_to", dollars),
    created_from: pick("created_from", day), created_to: pick("created_to", day), contacted_from: pick("contacted_from", day), contacted_to: pick("contacted_to", day),
    assigned_from: pick("assigned_from", day), assigned_to: pick("assigned_to", day),
    // Without a direction: names from A, numbers and dates from the highest, the longest quiet first.
    ...(sort ? { sort, dir: one(params.dir) === "desc" || (!params.dir && ["number", "value", "created_at"].includes(sort)) ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const leadParams = (filters: Partial<LeadFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them. Lost and junk leads stay out of sight until somebody searches or asks for them. */
export function leadQuery({ sort, dir, value_from, value_to, ...rest }: LeadFilters, everyStatus = false) {
  const query = leadParams(rest);
  if (value_from) query.set("value_from", String(Math.round(Number(value_from) * 100)));
  if (value_to) query.set("value_to", String(Math.round(Number(value_to) * 100)));
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  if (!everyStatus && !rest.q && !rest.status && !rest.state) query.set("state", "current");
  return query;
}

/** How many of the filters in the panel are on. The search box, the statuses and the shortcuts show themselves. */
export const leadFiltersOn = (filters: LeadFilters) => [filters.source, filters.member, filters.tag, filters.place, filters.value_from || filters.value_to, filters.created_from || filters.created_to, filters.contacted_from || filters.contacted_to, filters.assigned_from || filters.assigned_to].filter(Boolean).length;
