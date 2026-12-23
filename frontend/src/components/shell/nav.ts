import { AlarmClock, BadgeDollarSign, Banknote, BellRing, BookOpen, BookText, Boxes, Building2, CalendarClock, CalendarDays, Calculator, ChartColumn, CircleUserRound, ClipboardList, FileInput, FilePenLine, FileQuestion, FileSignature, FileText, FileUp, Files, FolderOpen, Gauge, GraduationCap, HardHat, Headphones, Images, Landmark, LayoutDashboard, LibraryBig, Link2, ListChecks, ListTodo, MailPen, Megaphone, MessageSquareReply, MessagesSquare, NotebookPen, PackageOpen, Palette, PhoneCall, Plane, Puzzle, Receipt, ReceiptText, Send, Server, Settings, ShoppingCart, StickyNote, Store, Sun, Tag, Tags, Timer, Trash2, Truck, Undo2, UserCog, UserRoundCheck, UserRoundSearch, UsersRound, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/crm";
import type { T } from "@/lib/i18n";

export type NavLink = { href: string; label: string; icon: LucideIcon };
/** A parent in the sidebar that opens to show its links. */
export type NavGroup = { id: string; title: string; icon: LucideIcon; links: NavLink[] };
export type NavEntry = NavLink | NavGroup;
export type AddonLink = { href: string; label: string };
/** A card on the Settings page. The keywords are other words people search for. */
export type SettingLink = NavLink & { description: string; keywords: string };
export type SettingSection = { title: string; links: SettingLink[] };

/** What a link needs: a grant, "admin" for administrators only, or nothing for every staff member. */
type Need = { access?: Permission | "admin" };
export type Access = { isAdmin: boolean; permissions: Permission[] };
export const allows = (access: Access, need: Permission | "admin") => access.isAdmin || (need !== "admin" && access.permissions.includes(need));
const visible = (access: Access) => (link: Need) => !link.access || allows(access, link.access);

/** Pinned under the sidebar links, so it stays in view however many parents are open. */
export const settingsLink: NavLink = { href: "/admin/settings", label: "Settings", icon: Settings };

/** Used all day, so always one click away. */
const everyday: (NavLink & Need)[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/leads", label: "Leads", icon: UsersRound },
  { href: "/admin/customers", label: "Customers", icon: Building2, access: "customers.manage" },
  { href: "/admin/projects", label: "Projects", icon: FolderOpen },
  { href: "/admin/tasks", label: "Tasks", icon: ClipboardList },
  { href: "/admin/calendar", label: "Calendar", icon: CalendarDays },
];

const parents: (Omit<NavGroup, "links"> & { links: (NavLink & Need)[] })[] = [
  { id: "my-work", title: "My work", icon: UserRoundCheck, links: [
    { href: "/admin/my-jobs", label: "My jobs", icon: Truck },
    { href: "/admin/todos", label: "My to-dos", icon: ListTodo },
    { href: "/admin/reminders", label: "Reminders", icon: BellRing },
    { href: "/admin/alarms", label: "My alarms", icon: AlarmClock },
    { href: "/admin/notes", label: "My notes", icon: StickyNote },
    { href: "/admin/time", label: "Timesheet", icon: Timer },
    { href: "/admin/work-log", label: "Work log", icon: NotebookPen },
    { href: "/admin/time-off", label: "Time off", icon: Plane },
  ] },
  { id: "communication", title: "Communication", icon: MessagesSquare, links: [
    { href: "/admin/chat", label: "Team chat", icon: MessagesSquare },
    { href: "/admin/phone", label: "Phone and texts", icon: PhoneCall, access: "phone.use" },
    { href: "/admin/support", label: "Support", icon: Headphones },
    { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  ] },
  { id: "sales", title: "Sales", icon: FileText, links: [
    { href: "/admin/proposals", label: "Proposals", icon: FilePenLine, access: "sales.view" },
    { href: "/admin/estimates", label: "Estimates", icon: FileText, access: "sales.view" },
    { href: "/admin/invoices", label: "Invoices", icon: ReceiptText, access: "sales.view" },
    { href: "/admin/payments", label: "Payments", icon: Banknote, access: "sales.view" },
    { href: "/admin/credit-notes", label: "Credit notes", icon: Undo2, access: "sales.view" },
    { href: "/admin/contracts", label: "Contracts", icon: FileSignature, access: "sales.view" },
    { href: "/admin/sales/items", label: "Price list", icon: Tag, access: "sales.view" },
    { href: "/admin/solar", label: "Solar", icon: Sun, access: "solar.manage" },
  ] },
  { id: "purchasing", title: "Purchasing", icon: ShoppingCart, links: [
    { href: "/admin/vendors", label: "Vendors", icon: HardHat, access: "purchasing.view" },
    { href: "/admin/purchase-orders", label: "Purchase orders", icon: PackageOpen, access: "purchasing.view" },
    { href: "/admin/vendor-quotes", label: "Vendor quotes", icon: FileQuestion, access: "purchasing.view" },
    { href: "/admin/vendor-bills", label: "Vendor bills", icon: ReceiptText, access: "purchasing.view" },
    { href: "/admin/vendor-contracts", label: "Subcontracts", icon: FileSignature, access: "purchasing.view" },
    { href: "/admin/purchasing-items", label: "Purchasing items", icon: Boxes, access: "purchasing.view" },
  ] },
  { id: "finance", title: "Finance", icon: Landmark, links: [
    { href: "/admin/expenses", label: "Expenses", icon: Receipt, access: "sales.view" },
    { href: "/admin/accounting", label: "Accounting", icon: Landmark, access: "accounting.view" },
    { href: "/admin/reports", label: "Reports", icon: ChartColumn, access: "sales.view" },
  ] },
  { id: "team", title: "Team", icon: BadgeDollarSign, links: [
    { href: "/admin/team", label: "Team and payroll", icon: BadgeDollarSign, access: "hr.manage" },
    { href: "/admin/team/activity", label: "Active time", icon: Gauge, access: "hr.manage" },
    { href: "/admin/applicants", label: "Job applicants", icon: UserRoundSearch, access: "hr.manage" },
  ] },
  { id: "library", title: "Files and guides", icon: LibraryBig, links: [
    { href: "/admin/files", label: "Files", icon: Files, access: "files.manage" },
    { href: "/admin/media", label: "Media", icon: Images },
    { href: "/admin/training", label: "Training", icon: GraduationCap },
    { href: "/admin/knowledge-base", label: "Knowledge base", icon: BookOpen, access: "knowledge_base.view" },
    { href: "/admin/links", label: "Links", icon: Link2 },
    { href: "/admin/calculators", label: "Calculators", icon: Calculator },
  ] },
];

const settings: { title: string; links: (SettingLink & Need)[] }[] = [
  { title: "Your account", links: [
    { href: "/admin/profile", label: "Your profile", icon: CircleUserRound, description: "Your name, language, password, two-step sign-in and email alerts.", keywords: "account security 2fa code notifications change password" },
  ] },
  { title: "Company", links: [
    { href: "/admin/staff", label: "Staff and permissions", icon: UserCog, access: "admin", description: "Invite teammates and choose what each person can open.", keywords: "users team roles access add employee invite login" },
    { href: "/admin/appearance", label: "Appearance", icon: Palette, access: "admin", description: "Logo, brand name, colors and sign-in pictures.", keywords: "theme branding color image design" },
    { href: "/admin/email-templates", label: "Email wording", icon: MailPen, access: "admin", description: "What customers and new staff read in the CRM's emails.", keywords: "templates message text spanish" },
    { href: "/admin/custom-fields", label: "Custom fields", icon: ListChecks, access: "admin", description: "Extra details to keep on customers, projects, documents and staff.", keywords: "extra more details form" },
    { href: "/admin/upload-types", label: "File uploads", icon: FileUp, access: "admin", description: "Which file types staff and customers can upload.", keywords: "attachments extensions pdf documents allowed" },
  ] },
  { title: "Leads and customers", links: [
    { href: "/admin/lead-settings", label: "Lead statuses and sources", icon: Tags, access: "admin", description: "The stages leads move through and where they come from.", keywords: "pipeline stage status board" },
    { href: "/admin/lead-forms", label: "Lead forms", icon: FileInput, access: "admin", description: "Forms for your website and Facebook ads that create leads.", keywords: "web to lead website facebook embed capture" },
    { href: "/admin/customers/groups", label: "Customer groups", icon: UsersRound, access: "customers.manage", description: "Sort customers into groups to filter the list.", keywords: "category segment" },
    { href: "/admin/calendar/booking", label: "Booking page", icon: CalendarClock, access: "appointments.manage", description: "Online booking: services, company hours and staff hours.", keywords: "appointment schedule working hours availability" },
    { href: "/admin/project-statuses", label: "Project statuses", icon: FolderOpen, access: "admin", description: "The steps projects go through, their colors and their order.", keywords: "stage phase job progress workflow" },
  ] },
  { title: "Sales and money", links: [
    { href: "/admin/sales/settings", label: "Sales settings", icon: ReceiptText, access: "sales.manage", description: "Company details, how PDFs look, tax rates and document numbers.", keywords: "invoice estimate tax address numbering prefix pdf logo" },
    { href: "/admin/agreements/templates", label: "Contract templates", icon: FileSignature, access: "sales.manage", description: "Wording to start contracts and proposals from.", keywords: "proposal agreement text" },
    { href: "/admin/vendor-contracts/templates", label: "Subcontract templates", icon: HardHat, access: "purchasing.manage", description: "Wording to start vendor contracts from.", keywords: "vendor subcontractor text" },
    { href: "/admin/accounting/settings", label: "Accounting settings", icon: Landmark, access: "accounting.manage", description: "How invoices, payments and expenses land in the books.", keywords: "accounts ledger bookkeeping" },
    { href: "/admin/expense-categories", label: "Expense categories", icon: Receipt, access: "admin", description: "What costs are sorted into, and their order.", keywords: "costs spending type list" },
    { href: "/admin/solar/settings", label: "Solar settings", icon: Sun, access: "solar.manage", description: "Prices and savings numbers, equipment, utilities and the public calculator.", keywords: "roof panels utility calculator" },
  ] },
  { title: "Phone and support", links: [
    { href: "/admin/phone/settings", label: "Phone settings", icon: PhoneCall, access: "admin", description: "Who rings, greeting, voicemail, recording, direct lines and automatic texts.", keywords: "twilio calls sms ring number call results" },
    { href: "/admin/support/departments", label: "Support departments", icon: Headphones, access: "support.manage", description: "Ticket departments, their members and email to ticket.", keywords: "mailbox imap tickets" },
    { href: "/admin/support/replies", label: "Saved replies", icon: MessageSquareReply, access: "support.manage", description: "Ready-made answers for support tickets.", keywords: "canned predefined templates" },
    { href: "/admin/knowledge-base/groups", label: "Knowledge base groups", icon: BookText, access: "knowledge_base.manage", description: "How help articles are sorted, and which groups customers can see.", keywords: "help center articles" },
  ] },
  { title: "Connections and system", links: [
    { href: "/admin/addons", label: "Add-ons and connections", icon: Puzzle, access: "admin", description: "Connect Twilio, Square, Google and Facebook, and turn optional features on or off.", keywords: "integrations api keys payments card twilio square google facebook telegram store sign-up modules" },
    { href: "/admin/telegram", label: "Telegram alerts", icon: Send, access: "admin", description: "Which Telegram chats hear about leads, invoices and payments.", keywords: "notifications bot" },
    { href: "/admin/trash", label: "Trash", icon: Trash2, access: "admin", description: "Bring back deleted records.", keywords: "restore deleted undo recover" },
  ] },
];

/** The settings this person can open. The API's rules remain the real check. */
export function settingSections(access: Access, addons: AddonLink[], t: T): SettingSection[] {
  const hosting = access.isAdmin && addons.find((link) => link.href === "/admin/hosting");
  return settings.map(({ title, links }): SettingSection => ({
    title: t(title),
    links: [
      ...links.filter(visible(access)).map(({ href, label, icon, description, keywords }) => ({ href, label: t(label), icon, description: t(description), keywords: t(keywords) })),
      ...(hosting && title === "Connections and system" ? [{ href: hosting.href, label: t(hosting.label), icon: Server, description: t("Bluehost mailboxes, forwarders and domains."), keywords: "cpanel email bluehost" }] : []),
    ],
  })).filter((section) => section.links.length);
}

export const isGroup = (entry: NavEntry): entry is NavGroup => "links" in entry;

/** The sidebar: everyday links, parents that open, then Settings. A parent with one link is shown as that link. */
export function navEntries(access: Access, addons: AddonLink[], t: T): NavEntry[] {
  const extra = (id: string): NavLink[] => addons.flatMap(({ href, label }) => {
    if (href === "/admin/hosting") return [];
    if (href === "/admin/store") return id === "sales" && allows(access, "sales.view") ? [{ href, label: t(label), icon: Store }] : [];
    return id === "library" ? [{ href, label: t(label), icon: Link2 }] : [];
  });
  const plain = ({ href, label, icon }: NavLink): NavLink => ({ href, label: t(label), icon });
  const groups = parents.map(({ id, title, icon, links }): NavGroup => ({ id, title: t(title), icon, links: [...links.filter(visible(access)).map(plain), ...extra(id)] }));
  return [
    ...everyday.filter(visible(access)).map(plain),
    ...groups.filter((group) => group.links.length).map((group) => group.links.length === 1 ? group.links[0] : group),
    plain(settingsLink),
  ];
}

export function isActive(path: string, href: string) {
  return path === href || (href !== "/admin" && path.startsWith(href + "/"));
}

/** Where this page sits: its own link, and the parent or Settings above it. The most exact address wins. */
export function currentPlace(path: string, entries: NavEntry[], sections: SettingSection[]): { link: NavLink; group?: NavGroup; setting?: boolean } | undefined {
  // One estimate, invoice or credit note: the address doesn't say which, so only its menu is marked.
  const one = { href: "/admin/sales", label: "Estimates and invoices", icon: FileText };
  return [
    ...entries.flatMap((entry) => isGroup(entry) && entry.id === "sales" ? [{ link: one, group: entry }] : []),
    ...entries.flatMap((entry) => isGroup(entry) ? entry.links.map((link) => ({ link, group: entry })) : [{ link: entry }]),
    ...sections.flatMap((section) => section.links.map((link) => ({ link, setting: true }))),
  ].filter(({ link }) => isActive(path, link.href)).sort((a, b) => b.link.href.length - a.link.href.length)[0];
}
