import type { Agreement } from "./agreements";
import type { Direction } from "./list-view";
import { tagParam } from "./record-tags";
import { parseCents } from "./sales";

/** The Proposals page: its states, what the address can hold and what the API takes. */
export const proposalStates = {
  draft: "Draft", sent: "Sent", open: "Open", revised: "Revised", declined: "Declined", accepted: "Accepted",
  expired: "Expired", waiting: "Awaiting signature", void: "Withdrawn", hidden: "Hidden from the customer",
} as const;
export type ProposalState = keyof typeof proposalStates;
/** The columns of the board. A proposal is always in one of them, or withdrawn. */
export const boardStates = ["draft", "sent", "open", "revised", "declined", "accepted"] as const;
export type BoardState = (typeof boardStates)[number];
export const proposalInk: Partial<Record<ProposalState, string>> = { draft: "gray", sent: "blue", open: "blue", revised: "gold", declined: "red", accepted: "green", expired: "gold" };
export const proposalPill: Record<BoardState | "void", string> = { draft: "pill-new", sent: "pill-contacted", open: "pill-open", revised: "pill-qualified", declined: "pill-lost", accepted: "pill-won", void: "pill-closed" };
export const proposalSorts = ["number", "title", "value", "proposal_date", "valid_until", "created_at"] as const;
export type ProposalSort = (typeof proposalSorts)[number];

export type ProposalFilters = {
  q: string; tag: string; state: string; assigned: string; year: string; date_from: string; date_to: string; value_min: string; value_max: string;
  customer: string; lead: string; project: string; sort?: ProposalSort; dir?: Direction;
};
export type ProposalSummary = { total: number; trash: number; states: { state: ProposalState; count: number; total_cents: number }[]; years: number[]; team: { id: number; name: string }[] };
export type ProposalColumn = { state: BoardState; count: number; total_cents: number; proposals: Agreement[] };

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const amounts = ["value_min", "value_max"] as const;

export function readProposalFilters(params: Params): ProposalFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const amount = (name: string) => parseCents(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const sort = proposalSorts.find((name) => name === one(params.sort));
  const id = /^\d{1,15}$/, day = /^\d{4}-\d{2}-\d{2}$/;
  return {
    q: one(params.q).trim().slice(0, 100), tag: tagParam(one(params.tag)), state: Object.hasOwn(proposalStates, one(params.state)) ? one(params.state) : "",
    assigned: pick("assigned", id), year: pick("year", /^(199\d|20\d\d)$/), date_from: pick("date_from", day), date_to: pick("date_to", day),
    value_min: amount("value_min"), value_max: amount("value_max"), customer: pick("customer", id), lead: pick("lead", id), project: pick("project", id),
    ...(sort ? { sort, dir: one(params.dir) === "asc" ? "asc" as const : "desc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const proposalParams = (filters: Partial<ProposalFilters>, extra: Record<string, string> = {}) =>
  new URLSearchParams(Object.entries({ ...filters, ...extra }).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them. */
export function proposalQuery({ sort, dir, ...rest }: ProposalFilters) {
  const query = proposalParams(rest);
  for (const name of amounts) if (rest[name]) query.set(name, String(parseCents(rest[name]) ?? 0));
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "desc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box shows itself. */
export const proposalFiltersOn = (filters: ProposalFilters) => [filters.state, filters.assigned, filters.tag, filters.year, filters.date_from || filters.date_to, filters.value_min || filters.value_max, filters.customer, filters.lead, filters.project].filter(Boolean).length;

/** The column a proposal is in. */
export const stateOf = (proposal: Pick<Agreement, "status" | "stage">): BoardState | "void" => proposal.status === "sent" ? proposal.stage ?? "sent" : proposal.status;
