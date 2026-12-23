import type { RelatedKind, TaskPriority, TaskStatus } from "./delivery";
import { taskPriorities, taskStatuses } from "./delivery";
import { can, type StaffMember, type User } from "./crm";
import type { Direction } from "./list-view";
import { tagParam } from "./record-tags";

/** The Tasks page: its shortcuts, what the address can hold and what the API takes. */
export const taskStates = {
  open: "Not completed", mine: "My tasks", following: "Tasks I follow", unassigned: "Nobody assigned", today: "Today's tasks", overdue: "Overdue", week: "Due in the next 7 days", upcoming: "Starting later",
  recurring: "Repeating", billable: "Billable", billed: "Billed",
} as const;
export type TaskState = keyof typeof taskStates;
export const taskAbout = { project: "Projects", customer: "Customers", lead: "Leads", agreement: "Contracts and proposals", document: "Estimates and invoices", ticket: "Support tickets", expense: "Expenses" } as const;
export const taskSorts = ["number", "name", "status", "priority", "starts_on", "due_on", "created_at"] as const;
export type TaskSort = (typeof taskSorts)[number];
export type TaskSummary = { total: number; statuses: { key: TaskStatus; count: number; mine: number }[]; states: Record<TaskState, number> };
export type OverviewTask = {
  id: number; name: string; project: StaffMember | null; status: TaskStatus; priority: TaskPriority; starts_on: string | null; due_on: string | null; finished_on: string | null; on_time: boolean | null;
  files: number; comments: number; checklist: number; checklist_done: number; minutes: number; assignees: StaffMember[];
};

export type TaskFilters = {
  q: string; status: string; state: string; priority: string; member: string; about: string; tag: string; standalone: string;
  /** One record's tasks, from the links on its page. */
  customer: string; lead: string; project_id: string;
  start_from: string; start_to: string; due_from: string; due_to: string; sort?: TaskSort; dir?: Direction;
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const day = /^\d{4}-\d{2}-\d{2}$/, id = /^\d{1,15}$/;

export function readTaskFilters(params: Params): TaskFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const known = (name: string, list: object) => Object.hasOwn(list, one(params[name])) ? one(params[name]) : "";
  const sort = taskSorts.find((name) => name === one(params.sort));
  return {
    q: one(params.q).trim().slice(0, 100), status: known("status", taskStatuses),
    // ?due= and ?mine=1 are how other pages have linked here.
    state: known("state", taskStates) || (["overdue", "week"].includes(one(params.due)) ? one(params.due) : one(params.mine) === "1" ? "mine" : ""),
    priority: known("priority", taskPriorities), member: pick("member", id), about: known("about", taskAbout), tag: tagParam(one(params.tag)), standalone: one(params.standalone) === "1" ? "1" : "",
    customer: pick("customer", id), lead: pick("lead", id), project_id: pick("project_id", id),
    start_from: pick("start_from", day), start_to: pick("start_to", day), due_from: pick("due_from", day), due_to: pick("due_to", day),
    ...(sort ? { sort, dir: one(params.dir) === "desc" || (!params.dir && ["number", "priority"].includes(sort)) ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const taskParams = (filters: Partial<TaskFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them. Finished tasks stay out of sight until somebody searches or asks for them. */
export function taskQuery({ sort, dir, ...rest }: TaskFilters, everyStatus = false) {
  const query = taskParams(rest);
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  if (!everyStatus && !rest.q && !rest.status && !rest.state) query.set("state", "open");
  return query;
}

/** How many of the filters in the panel are on. The search box, the statuses and the shortcuts show themselves. */
export const taskFiltersOn = (filters: TaskFilters) => [filters.priority, filters.member, filters.about || filters.standalone, filters.tag, filters.start_from || filters.start_to, filters.due_from || filters.due_to].filter(Boolean).length;
export type RelatedChoice = { kind: RelatedKind; id: number; name: string };

/** What this person may tie a task to. A project is only for a new one: its tasks belong to its own team. */
export function mayRelate(viewer: User, fresh: boolean): RelatedKind[] {
  return [...(fresh && can(viewer, "projects.manage") ? ["project" as const] : []), ...(can(viewer, "customers.manage") ? ["customer" as const] : []), "lead",
    ...(can(viewer, "sales.view") ? ["contract", "proposal", "estimate", "invoice", "expense"] as const : []), ...(can(viewer, "support.manage") ? ["ticket" as const] : [])];
}
