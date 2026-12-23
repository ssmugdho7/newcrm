import { parseCents } from "./sales";
import { tagParam } from "./record-tags";

/** The Contracts and Proposals lists: what the address can hold, what the API takes, and what a browser remembers. */
export const contractStates = { active: "Active", expired: "Expired", expiring: "About to expire", recent: "Recently added", waiting: "Awaiting signature", draft: "Drafts", hidden: "Hidden from the customer" } as const;
export const signatureStates = { signed: "Signed", unsigned: "Not signed", marked: "Marked as signed" } as const;
export const listSorts = ["number", "title", "value", "starts_on", "ends_on", "created_at"] as const;
export type ListSort = (typeof listSorts)[number];
export type Direction = "asc" | "desc";
export const pageSizes = [10, 25, 50, 100, 500] as const;

export type ListFilters = {
  q: string; tag: string; state: string; signature: string; types: number[]; year: string; customer: string; lead: string; project: string;
  starts_from: string; starts_to: string; ends_from: string; ends_to: string; value_min: string; value_max: string;
  sort?: ListSort; dir?: Direction;
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const dates = ["starts_from", "starts_to", "ends_from", "ends_to"] as const;
const amounts = ["value_min", "value_max"] as const;

export function readFilters(params: Params): ListFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const types = [params.type ?? []].flat().flatMap((value) => value.split(",")).filter((value) => /^\d{1,10}$/.test(value)).map(Number);
  const sort = listSorts.find((name) => name === one(params.sort));
  return {
    q: one(params.q).trim().slice(0, 100), tag: tagParam(one(params.tag)),
    state: one(params.state) in contractStates ? one(params.state) : "", signature: one(params.signature) in signatureStates ? one(params.signature) : "",
    types: [...new Set(types)].slice(0, 100), year: pick("year", /^(19[9]\d|20\d\d)$/), customer: pick("customer", /^\d{1,15}$/), lead: pick("lead", /^\d{1,15}$/), project: pick("project", /^\d{1,15}$/),
    ...Object.fromEntries(dates.map((name) => [name, pick(name, /^\d{4}-\d{2}-\d{2}$/)])) as Record<(typeof dates)[number], string>,
    ...Object.fromEntries(amounts.map((name) => [name, parseCents(one(params[name]).trim()) ? one(params[name]).trim() : ""])) as Record<(typeof amounts)[number], string>,
    ...(sort ? { sort, dir: one(params.dir) === "desc" ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export function filterParams(filters: Partial<ListFilters>, extra: Record<string, string> = {}) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (name === "types") { if ((value as number[]).length) query.set("type", (value as number[]).join(",")); }
    else if (typeof value === "string" && value) query.set(name, value);
  }
  for (const [name, value] of Object.entries(extra)) if (value) query.set(name, value);
  return query;
}

/** The filters as the API takes them. */
export function contractQuery(filters: ListFilters) {
  const query = new URLSearchParams();
  for (const name of ["q", "tag", "state", "signature", "year", "customer", "lead", "project", ...dates] as const) if (filters[name]) query.set(name, filters[name]);
  for (const name of amounts) if (filters[name]) query.set(name, String(parseCents(filters[name]) ?? 0));
  filters.types.forEach((id) => query.append("types[]", String(id)));
  if (filters.sort) { query.set("sort", filters.sort); query.set("direction", filters.dir ?? "asc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box, the counters and the tag show themselves. */
export const filtersOn = (filters: ListFilters) => [filters.state, filters.signature, filters.types.length, filters.year, filters.tag, filters.starts_from || filters.starts_to, filters.ends_from || filters.ends_to, filters.value_min || filters.value_max, filters.customer, filters.lead, filters.project].filter(Boolean).length;

/** Kept in a cookie per list, so the next visit looks the way this person left it. */
export type ListPrefs = { sort?: ListSort; dir?: Direction; per?: number; columns?: string[] };
export const prefsCookie = (kind: string) => `crm_list_${kind}`;
export function readPrefs(raw: string | undefined): ListPrefs {
  try {
    const saved = JSON.parse(raw ? decodeURIComponent(raw) : "{}") as ListPrefs;
    return {
      ...(listSorts.includes(saved.sort as ListSort) ? { sort: saved.sort, dir: saved.dir === "desc" ? "desc" : "asc" } : {}),
      ...(pageSizes.includes(saved.per as (typeof pageSizes)[number]) ? { per: saved.per } : {}),
      ...(Array.isArray(saved.columns) ? { columns: saved.columns.filter((name) => typeof name === "string" && /^[a-z_]{1,20}\d{0,10}$/.test(name)).slice(0, 80) } : {}),
    };
  } catch { return {}; }
}
