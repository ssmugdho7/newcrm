import { AlarmClock, Sun, Send, PhoneCall, Images, StickyNote, Landmark, BadgeDollarSign, BellRing, Calculator, BookOpen, NotebookPen, Plane, Boxes, HardHat, PackageOpen, Building2, CalendarDays, ChartColumn, ClipboardList, Truck, FileQuestion, FileSignature, FileText, FileUp, Files, FolderOpen, GraduationCap, Headphones, LayoutDashboard, Link2, ListChecks, ListTodo, MailPen, Megaphone, MessagesSquare, Palette, Puzzle, Receipt, ReceiptText, Server, Timer, Trash2, UserCog, UserRoundSearch, UsersRound, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/crm";

export type NavLink = { href: string; label: string; icon: LucideIcon };
export type AddonLink = { href: string; label: string };
export type NavGroup = { title: string; links: NavLink[] };

const workspaceLinks: NavLink[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/leads", label: "Leads", icon: UsersRound },
  { href: "/admin/projects", label: "Projects", icon: FolderOpen },
  { href: "/admin/tasks", label: "Tasks", icon: ClipboardList },
  { href: "/admin/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/admin/my-jobs", label: "My jobs", icon: Truck },
  { href: "/admin/reminders", label: "Reminders", icon: BellRing },
  { href: "/admin/alarms", label: "My alarms", icon: AlarmClock },
  { href: "/admin/todos", label: "My to-dos", icon: ListTodo },
  { href: "/admin/notes", label: "My notes", icon: StickyNote },
  { href: "/admin/time", label: "Timesheet", icon: Timer },
  { href: "/admin/links", label: "Links", icon: Link2 },
  { href: "/admin/calculators", label: "Calculators", icon: Calculator },
  { href: "/admin/media", label: "Media", icon: Images },
  { href: "/admin/time-off", label: "Time off", icon: Plane },
  { href: "/admin/work-log", label: "Work log", icon: NotebookPen },
  { href: "/admin/support", label: "Support", icon: Headphones },
  { href: "/admin/chat", label: "Team chat", icon: MessagesSquare },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/training", label: "Training", icon: GraduationCap },
];

/** Each management link names the grant that opens it; "admin" links are for administrators only. */
const managementLinks: (NavLink & { access: Permission | "admin" })[] = [
  { href: "/admin/customers", label: "Customers", icon: Building2, access: "customers.manage" },
  { href: "/admin/phone", label: "Phone and texts", icon: PhoneCall, access: "phone.use" },
  { href: "/admin/solar", label: "Solar", icon: Sun, access: "solar.manage" },
  { href: "/admin/sales", label: "Sales", icon: FileText, access: "sales.view" },
  { href: "/admin/agreements", label: "Contracts", icon: FileSignature, access: "sales.view" },
  { href: "/admin/expenses", label: "Expenses", icon: Receipt, access: "sales.view" },
  { href: "/admin/vendors", label: "Vendors", icon: HardHat, access: "purchasing.view" },
  { href: "/admin/purchase-orders", label: "Purchase orders", icon: PackageOpen, access: "purchasing.view" },
  { href: "/admin/purchasing-items", label: "Purchasing items", icon: Boxes, access: "purchasing.view" },
  { href: "/admin/vendor-quotes", label: "Vendor quotes", icon: FileQuestion, access: "purchasing.view" },
  { href: "/admin/vendor-bills", label: "Vendor bills", icon: ReceiptText, access: "purchasing.view" },
  { href: "/admin/vendor-contracts", label: "Subcontracts", icon: FileSignature, access: "purchasing.view" },
  { href: "/admin/team", label: "Team and payroll", icon: BadgeDollarSign, access: "hr.manage" },
  { href: "/admin/applicants", label: "Job applicants", icon: UserRoundSearch, access: "hr.manage" },
  { href: "/admin/reports", label: "Reports", icon: ChartColumn, access: "sales.view" },
  { href: "/admin/accounting", label: "Accounting", icon: Landmark, access: "accounting.view" },
  { href: "/admin/files", label: "Files", icon: Files, access: "files.manage" },
  { href: "/admin/knowledge-base", label: "Knowledge base", icon: BookOpen, access: "knowledge_base.view" },
  { href: "/admin/staff", label: "Staff", icon: UserCog, access: "admin" },
  { href: "/admin/custom-fields", label: "Custom fields", icon: ListChecks, access: "admin" },
  { href: "/admin/email-templates", label: "Email wording", icon: MailPen, access: "admin" },
  { href: "/admin/telegram", label: "Telegram alerts", icon: Send, access: "admin" },
  { href: "/admin/addons", label: "Add-ons", icon: Puzzle, access: "admin" },
  { href: "/admin/appearance", label: "Appearance", icon: Palette, access: "admin" },
  { href: "/admin/upload-types", label: "File uploads", icon: FileUp, access: "admin" },
  { href: "/admin/trash", label: "Trash", icon: Trash2, access: "admin" },
];

export type Access = { isAdmin: boolean; permissions: Permission[] };
export const allows = (access: Access, need: Permission | "admin") => access.isAdmin || (need !== "admin" && access.permissions.includes(need));

/** Links mirror the API's rules, which remain the real check. The hosting add-on sits with management for administrators. */
export function navGroups(access: Access, addons: AddonLink[]): NavGroup[] {
  const hosting = addons.filter((link) => link.href === "/admin/hosting").map((link) => ({ ...link, icon: Server }));
  const others = addons.filter((link) => link.href !== "/admin/hosting").map((link) => ({ ...link, icon: Link2 }));
  const groups: NavGroup[] = [{ title: "Workspace", links: [...workspaceLinks, ...others] }];
  const management = [...managementLinks.filter((link) => allows(access, link.access)).map(({ href, label, icon }) => ({ href, label, icon })), ...(access.isAdmin ? hosting : [])];
  if (management.length) groups.push({ title: "Management", links: management });
  return groups;
}

export function isActive(path: string, href: string) {
  return path === href || (href !== "/admin" && path.startsWith(href + "/"));
}

export function currentLink(path: string, groups: NavGroup[]) {
  return groups.flatMap((group) => group.links).filter((link) => isActive(path, link.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
