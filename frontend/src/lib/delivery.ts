import type { StaffMember } from "./crm";

export const projectStatuses = {
  planning: "Planning",
  in_progress: "In progress",
  completed: "Completed",
};
export const taskStatuses = {
  not_started: "Not started",
  in_progress: "In progress",
  review: "In review",
  completed: "Completed",
};

export type ProjectStatus = keyof typeof projectStatuses;
export type TaskStatus = keyof typeof taskStatuses;
export type Project = {
  id: number; name: string; status: ProjectStatus; summary: string; client_visible: boolean;
  customer_account: StaffMember; members?: StaffMember[]; tasks_count: number;
};
export type PortalProject = Pick<Project, "id" | "name" | "status" | "summary"> & {
  tasks: Pick<Task, "id" | "name" | "status" | "due_on">[];
};
export type Task = {
  id: number; name: string; description: string | null; status: TaskStatus; due_on: string | null;
  client_visible: boolean; project_id: number | null; project: StaffMember | null; assignees: StaffMember[]; followers?: StaffMember[];
  created_by?: number | null; creator?: StaffMember | null;
  customer_account?: StaffMember | null; lead?: StaffMember | null;
};
export type DeliveryPage<T> = { data: T[]; current_page: number; last_page: number; total: number };

export function pageNumber(value: string | undefined) {
  return value && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}
