export type Area = "staff" | "customer";
export type StaffMember = { id: number; name: string };
export type User = StaffMember & {
  email: string; role: "admin" | "staff" | "customer"; permissions: Permission[]; portal_permissions?: PortalPermission[];
};

/** A customer contact's own portal rights (see backend app/Support/PortalPermissions.php). */
export const portalPermissions = {
  projects: { label: "Projects", description: "Project progress, tasks and milestones" },
  invoices: { label: "Invoices", description: "Invoices, balances and payments" },
  estimates: { label: "Estimates", description: "Estimates sent to the account" },
  support: { label: "Support", description: "Open and reply to their own tickets" },
} as const;
/** Kept from legacy records for when contracts and proposals reach the portal. */
export const futurePortalPermissions = ["contracts", "proposals"] as const;
export type PortalPermission = keyof typeof portalPermissions | (typeof futurePortalPermissions)[number];
export function portalCan(user: Pick<User, "role" | "portal_permissions">, permission: PortalPermission) {
  return user.role === "customer" && (user.portal_permissions ?? []).includes(permission);
}

/** Feature grants (see backend app/Support/Permissions.php). Administrators hold all of them. */
export const permissions = ["leads.view_all", "leads.delete", "customers.manage", "projects.manage", "support.manage", "files.manage", "sales.manage", "appointments.manage"] as const;
export type Permission = (typeof permissions)[number];
export function can(user: Pick<User, "role" | "permissions">, permission: Permission) {
  return user.role === "admin" || (user.role === "staff" && (user.permissions ?? []).includes(permission));
}

export const leadStatuses = {
  new: "New", contacted: "Contacted", qualified: "Qualified", won: "Won", lost: "Lost",
} as const;
export type LeadStatus = keyof typeof leadStatuses;
export const leadSources = { referral: "Referral", website: "Website", phone: "Phone", other: "Other" } as const;

export type Lead = {
  id: number; name: string; email: string | null; phone: string | null; status: LeadStatus;
  source: keyof typeof leadSources; created_at: string; assignees: StaffMember[];
};
export type Page<T> = { data: T[]; meta: { current_page: number; last_page: number; total: number } };
export type Dashboard = {
  metrics: Record<"leads" | "new_leads" | "qualified_leads" | "won_leads", number>;
  recent_leads: Lead[];
};
export type Project = { id: number; name: string; status: string; summary: string | null; updated_at: string };

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();
}
export function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York",
  }).format(new Date(date));
}
export function isLeadStatus(value: string): value is LeadStatus {
  return Object.hasOwn(leadStatuses, value);
}
