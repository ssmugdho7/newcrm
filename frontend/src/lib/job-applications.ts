export type ApplicationStatus = "new" | "reviewing" | "interview" | "hired" | "declined";
export const statusLabels: Record<ApplicationStatus, string> = { new: "New", reviewing: "Reviewing", interview: "Interview", hired: "Hired", declined: "Not a fit" };
export const statusPill: Record<ApplicationStatus, string> = { new: "pill-open", reviewing: "pill-review", interview: "pill-qualified", hired: "pill-won", declined: "pill-closed" };
export type ApplicationRow = { id: number; name: string; position: string; status: ApplicationStatus; rating: number | null; phone: string; email: string; files: number; applied_at: string };
export type ApplicationList = { data: ApplicationRow[]; meta: { current_page: number; last_page: number; total: number; counts: Partial<Record<ApplicationStatus, number>> } };
export type Application = ApplicationRow & {
  first_name: string; last_name: string | null; address: string | null; experience: string | null; available_on: string | null; employment_type: string | null;
  education: string | null; skills: string[]; answers: { question: string; answer: "yes" | "no" }[]; about: string | null; reference: string | null;
  emergency_contact: string | null; signed_name: string | null; signed_at: string | null; staff_notes: string | null; reviewed_by: string | null;
  assessments: Record<string, { score: number; summary: string | null }> | null; files: { id: number; kind: "resume" | "license"; name: string; size: number }[];
};
export type ApplicationForm = { company: string; positions: string[]; employment: string[]; education: string[]; questions: Record<string, string> };
export type ApplicationState = { saved?: boolean; message?: string; fields?: Record<string, string[]>; stamp?: number };
export const isStatus = (value: unknown): value is ApplicationStatus => typeof value === "string" && value in statusLabels;
