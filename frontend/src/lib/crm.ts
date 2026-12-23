import { intlLocale, type Locale } from "./i18n";
export type Area = "staff" | "customer";
export type StaffMember = { id: number; name: string };
export type User = StaffMember & {
  email: string; role: "admin" | "staff" | "customer"; permissions: Permission[]; portal_permissions?: PortalPermission[]; email_notifications?: boolean; two_factor_enabled?: boolean; browser_phone?: boolean; locale?: "en" | "es"; /** An administrator is looking at the portal as this contact, for a short time and without changing anything. */ portal_visit?: boolean;
};

/** A customer contact's own portal rights (see backend app/Support/PortalPermissions.php). */
export const portalPermissions = {
  projects: { label: "Projects", description: "Project progress, tasks and milestones" },
  invoices: { label: "Invoices", description: "Invoices, balances and payments" },
  estimates: { label: "Estimates", description: "Estimates sent to the account" },
  support: { label: "Support", description: "Open and reply to their own tickets" },
  contracts: { label: "Contracts", description: "Read and sign contracts" },
  proposals: { label: "Proposals", description: "Read, accept or decline proposals" },
} as const;
export type PortalPermission = keyof typeof portalPermissions;
export function portalCan(user: Pick<User, "role" | "portal_permissions">, permission: PortalPermission) {
  return user.role === "customer" && (user.portal_permissions ?? []).includes(permission);
}

/** Feature grants (see backend app/Support/Permissions.php). Administrators hold all of them. */
export const permissions = ["leads.view_all", "leads.delete", "customers.manage", "projects.manage", "support.manage", "files.manage", "sales.view", "sales.manage", "purchasing.view", "purchasing.manage", "knowledge_base.view", "knowledge_base.manage", "hr.manage", "appointments.manage", "training.manage", "time_off.approve", "accounting.view", "accounting.manage", "phone.use", "solar.manage"] as const;
export type Permission = (typeof permissions)[number];
export function can(user: Pick<User, "role" | "permissions">, permission: Permission) {
  return user.role === "admin" || (user.role === "staff" && (user.permissions ?? []).includes(permission));
}

export type LeadStatus = string;

export type Lead = {
  id: number; name: string; email: string | null; phone: string | null; status: LeadStatus;
  source: string; created_at: string; assignees: StaffMember[];
  company?: string | null; title?: string | null; website?: string | null; address?: string | null;
  city?: string | null; state?: string | null; zip?: string | null; country?: string | null;
  description?: string | null; value_cents?: number | null; tags?: string[];
  custom_fields?: Record<string, string>; is_public?: boolean; last_contacted_at?: string | null;
  language?: string | null; junk?: boolean; assigned_at?: string | null; created_by?: StaffMember | null; /** The customer it became. */ customer?: StaffMember | null;
  notes_count?: number; files_count?: number; tasks_count?: number; field_values?: Record<string, string>; can_update?: boolean;
};
export type Page<T> = { data: T[]; meta: { current_page: number; last_page: number; total: number } };
export type DashboardWidget = "announcements" | "lead_totals" | "pipeline_mix" | "my_todos" | "my_tasks" | "coming_up" | "unpaid_invoices" | "world_clocks" | "recent_leads";
export type DashboardLayout = { order: DashboardWidget[]; hidden: DashboardWidget[]; labels: Partial<Record<DashboardWidget, string>> };
export type Dashboard = {
  metrics: Record<"leads" | "new_leads" | "qualified_leads" | "won_leads", number>;
  recent_leads: Lead[];
  layout: DashboardLayout;
  my_todos: { open: number; items: { id: number; body: string; status: "todo" | "doing" }[] } | null;
  my_tasks: { open: number; overdue: number; items: { id: number; name: string; status: string; due_on: string | null; project: { id: number; name: string } | null }[] } | null;
  coming_up: { items: { kind: "appointment" | "event"; id: number; title: string; starts_at: string; ends_at: string | null }[] } | null;
  unpaid_invoices: { count: number; balance_cents: number; overdue_count: number; overdue_cents: number } | null;
  world_clocks: { zones: string[] } | null;
};
export type Project = { id: number; name: string; status: string; summary: string | null; updated_at: string };

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();
}
export function formatDate(date: string, locale: Locale = "en") {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York",
  }).format(new Date(date));
}
export function isLeadStatus(value: string): value is LeadStatus {
  return /^[a-z0-9_]{1,40}$/.test(value);
}
