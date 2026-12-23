import type { FieldColumn } from "./agreements";
import type { StaffMember } from "./crm";
import type { ProjectStatus as ProjectPhase } from "./delivery";
import type { Direction } from "./list-view";
import { tagParam } from "./record-tags";

/** The Projects page: its cards and shortcuts, what the address can hold and what the API takes. */
export const projectStates = { active: "Active jobs", overdue: "Overdue", permitted: "Permitted jobs", finished: "Finished", mine: "My projects", pinned: "Pinned" } as const;
export type ProjectState = keyof typeof projectStates;
export const projectPhases: Record<ProjectPhase, string> = { planning: "Planning", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" };
export const billingTypes = { fixed: "Fixed price", project_hours: "Hours at the project's rate", task_hours: "Hours at each task's rate" } as const;
export type BillingType = keyof typeof billingTypes;
export const projectSorts = ["number", "name", "customer", "starts_on", "deadline_on", "status", "cost", "created_at"] as const;
export type ProjectSort = (typeof projectSorts)[number];

export type ProjectStatusOption = { id: number; name: string; phase: ProjectPhase; color: string };
export type ProjectRow = {
  id: number; name: string; status: ProjectPhase; project_status: ProjectStatusOption | null; percent: number; pinned: boolean;
  starts_on: string | null; deadline_on: string | null; billing_type: BillingType; cost_cents?: number | null; rate_cents?: number | null; estimated_hours: number | null;
  customer_account: StaffMember; members: StaffMember[]; tasks_count: number; done_tasks_count: number; tag_names: string[]; field_values: Record<string, string>; created_at: string;
};
export type ProjectFields = FieldColumn[];
export type ProjectSummary = {
  total: number; states: Record<ProjectState, number>; statuses: (ProjectStatusOption & { count: number })[]; unset: Partial<Record<ProjectPhase, number>>;
  value_cents: number | null; billed_cents: number | null;
};
export type ProjectOverview = {
  counts: Partial<Record<string, number>>;
  money: {
    value_cents: number | null; approved_changes_cents: number; invoiced_cents?: number; paid_cents?: number; left_cents?: number | null; margin_cents?: number | null;
    expenses?: { total_cents: number; billable_cents: number; billed_cents: number; unbilled_cents: number };
  } | null;
  progress: { percent: number; from_tasks: boolean; tasks: number; done: number };
  days: { left: number; total: number | null; late: boolean } | null;
  minutes: { logged: number; billable: number; billed: number; unbilled: number };
  pinned: boolean;
};
export type ProjectBillables = {
  left_cents: number | null; billing_type: BillingType;
  tasks: { id: number; name: string; minutes: number; rate_cents: number | null }[];
  expenses: { id: number; title: string; amount_cents: number; spent_on: string }[];
};
export type GanttTask = { id: number; name: string; status: "not_started" | "in_progress" | "review" | "completed"; milestone_id: number | null; starts_on: string | null; due_on: string | null; assignees: StaffMember[] };
export type GanttMilestone = { id: number; name: string; status: "planned" | "in_progress" | "completed"; starts_on: string | null; due_on: string | null };
export type ProjectGantt = { starts_on: string | null; deadline_on: string | null; milestones: GanttMilestone[]; tasks: GanttTask[] };
export type ProjectTimeline = { id: number; name: string; customer: string | null; phase: ProjectPhase; color: string | null; status: string; starts_on: string | null; ends_on: string | null; progress: number };

export type ProjectFilters = {
  q: string; tag: string; customer: string; status: string; state: string; member: string; billing: string;
  start_from: string; start_to: string; deadline_from: string; deadline_to: string; sort?: ProjectSort; dir?: Direction;
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const id = /^\d{1,15}$/, day = /^\d{4}-\d{2}-\d{2}$/;

/** `money` says whether this person may see what projects cost. */
export function readProjectFilters(params: Params, money: boolean): ProjectFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const known = (name: string, list: object) => Object.hasOwn(list, one(params[name])) ? one(params[name]) : "";
  const sort = projectSorts.find((name) => name === one(params.sort) && (money || name !== "cost"));
  return {
    q: one(params.q).trim().slice(0, 120), tag: tagParam(one(params.tag)), customer: pick("customer", id), status: pick("status", id) || known("status", projectPhases),
    state: known("state", projectStates), member: pick("member", id), billing: known("billing", billingTypes),
    start_from: pick("start_from", day), start_to: pick("start_to", day), deadline_from: pick("deadline_from", day), deadline_to: pick("deadline_to", day),
    ...(sort ? { sort, dir: one(params.dir) === "desc" ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const projectParams = (filters: Partial<ProjectFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them. */
export function projectQuery({ sort, dir, ...rest }: ProjectFilters) {
  const query = projectParams(rest);
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box, the cards and the statuses show themselves. */
export const projectFiltersOn = (filters: ProjectFilters) => [filters.customer, filters.member, filters.billing, filters.tag, filters.start_from || filters.start_to, filters.deadline_from || filters.deadline_to].filter(Boolean).length;
