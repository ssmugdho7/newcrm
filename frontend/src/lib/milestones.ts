export const milestoneStatuses = {
  planned: "Planned",
  in_progress: "In progress",
  completed: "Completed",
};
export type PublicMilestone = { id: number; name: string; status: keyof typeof milestoneStatuses; due_on: string | null };
export type Milestone = PublicMilestone & { client_visible: boolean };
