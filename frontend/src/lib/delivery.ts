import type { StaffMember } from "./crm";
import { english, type T } from "./i18n";

export const projectStatuses = {
  planning: "Planning",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const taskPriorities = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };
export type TaskPriority = keyof typeof taskPriorities;
export const taskStatuses = {
  not_started: "Not started",
  in_progress: "In progress",
  review: "Awaiting feedback",
  testing: "Testing",
  completed: "Completed",
};

export type ProjectStatus = keyof typeof projectStatuses;
export type TaskStatus = keyof typeof taskStatuses;
export type Project = {
  id: number; name: string; status: ProjectStatus; summary: string; client_visible: boolean; permit_required?: boolean;
  starts_on?: string | null; scope_of_work?: string | null;
  customer_account: StaffMember; members?: StaffMember[]; tasks_count: number;
  project_status_id: number | null; project_status: { id: number; name: string; phase: ProjectStatus; color: string } | null; percent: number;
  deadline_on: string | null; finished_on: string | null; billing_type: "fixed" | "project_hours" | "task_hours"; cost_cents?: number | null; rate_cents?: number | null;
  estimated_hours: number | null; progress: number | null; created_at: string; creator?: StaffMember | null;
};
export type PortalProject = Pick<Project, "id" | "name" | "status" | "summary" | "percent" | "deadline_on" | "starts_on"> & {
  tasks: Pick<Task, "id" | "name" | "status" | "due_on">[];
};
export type RepeatUnit = "day" | "week" | "month" | "year";
export const repeatUnits: { value: RepeatUnit; label: string }[] = [
  { value: "day", label: "day(s)" }, { value: "week", label: "week(s)" }, { value: "month", label: "month(s)" }, { value: "year", label: "year(s)" },
];

/** "Repeats every 2 weeks, 3 of 10 made, next on Jan 17" style summary. */
export function repeatSummary(task: Pick<Task, "repeat_every" | "repeat_unit" | "repeat_cycles" | "repeat_count">, t: T = english) {
  if (!task.repeat_every || !task.repeat_unit) return null;
  const texts: Record<RepeatUnit, [one: string, many: string]> = {
    day: ["Every day", "Every {count} days"], week: ["Every week", "Every {count} weeks"], month: ["Every month", "Every {count} months"], year: ["Every year", "Every {count} years"],
  };
  const every = t(texts[task.repeat_unit][task.repeat_every === 1 ? 0 : 1], { count: task.repeat_every });
  return task.repeat_cycles ? t("{every}, {made} of {total} made", { every, made: task.repeat_count ?? 0, total: task.repeat_cycles }) : every;
}

export type Task = {
  id: number; name: string; description: string | null; status: TaskStatus; due_on: string | null;
  starts_on?: string | null; priority?: TaskPriority; project_milestone_id?: number | null; milestone?: StaffMember | null; billable?: boolean; hourly_rate_cents?: number | null;
  client_visible: boolean; project_id: number | null; project: StaffMember | null; assignees: StaffMember[]; followers?: StaffMember[];
  created_by?: number | null; creator?: StaffMember | null;
  repeat_every?: number | null; repeat_unit?: RepeatUnit | null; repeat_cycles?: number | null; repeat_count?: number; next_repeat_on?: string | null;
  recurring_parent_id?: number | null;
  customer_account?: StaffMember | null; lead?: StaffMember | null;
  /** Every staff member sees it. */ is_public?: boolean; completed_at?: string | null; can_edit?: boolean; can_move?: boolean; tag_names?: string[];
  /** The record it is about, as shown under its name. */ about?: { kind: RelatedKind; id: number; name: string } | null;
  comments_count?: number; files_count?: number; checklist_items_count?: number; checklist_done_count?: number;
};
/** What a task can be about: its name here, its page, and the form field that ties a task to it. */
export const relatedKinds = {
  project: { label: "Project", href: "/admin/projects", field: "project_id" }, customer: { label: "Customer", href: "/admin/customers", field: "customer_account_id" }, lead: { label: "Lead", href: "/admin/leads", field: "lead_id" },
  contract: { label: "Contract", href: "/admin/contracts", field: "agreement_id" }, proposal: { label: "Proposal", href: "/admin/proposals", field: "agreement_id" },
  estimate: { label: "Estimate", href: "/admin/sales", field: "sales_document_id" }, invoice: { label: "Invoice", href: "/admin/sales", field: "sales_document_id" }, credit_note: { label: "Credit note", href: "/admin/sales", field: "sales_document_id" },
  ticket: { label: "Support ticket", href: "/admin/support", field: "support_ticket_id" }, expense: { label: "Expense", href: "/admin/expenses", field: "expense_id" },
} as const;
export type RelatedKind = keyof typeof relatedKinds;
export type DeliveryPage<T> = { data: T[]; current_page: number; last_page: number; total: number };

export function pageNumber(value: string | undefined) {
  return value && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}

export type PermitStage = "planned" | "plan_review" | "issued" | "rough" | "final_passed";
export type ProjectPermit = {
  id: number; permit_type: string; permit_number: string | null; jurisdiction: string | null; stage: PermitStage; stage_label: string;
  applied_on: string | null; issued_on: string | null; expires_on: string | null; final_passed_on: string | null; notes: string | null; revision: number;
};
export type ProjectPermits = { data: ProjectPermit[]; meta: { permit_required: boolean; can_finish: boolean; stages: Record<PermitStage, string> } };

export type ChangeOrderStatus = "draft" | "approved" | "void";
export type ChangeOrder = {
  id: number; number: number; label: string; title: string; description: string | null; amount_cents: number; schedule_days: number | null;
  status: ChangeOrderStatus; approval_reference: string | null; approved_at: string | null; approved_by: string | null; revision: number;
};
export type ChangeOrders = { data: ChangeOrder[]; meta: { approved_cents: number; approved_days: number; draft_count: number } };

export type ScopeEntry = { day: number; name: string; title: string; details: string; date: string | null; task: { id: number; name: string; status: TaskStatus } | null };
export type ProjectSchedule = { source: "scope_of_work" | "summary" | null; starts_on: string | null; error: string | null; entries: ScopeEntry[] };
