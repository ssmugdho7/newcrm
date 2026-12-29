import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { NewStaffTicketForm } from "@/components/support/forms";
import { Panel } from "@/components/ui";
import { crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type StaffMember } from "@/lib/crm";
import type { Project } from "@/lib/delivery";
import type { TagUse } from "@/lib/record-tags";
import type { DepartmentOption, SupportContact, SupportService } from "@/lib/support";

export const generateMetadata = translatedTitle("New support ticket");

/** ?contact=, ?customer= and ?project= fill in who it is for when the page was opened from their page. */
export default async function NewStaffTicket({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const user = await requirePermission("support.manage");
  const params = await searchParams;
  const given = (name: string) => typeof params[name] === "string" && /^\d{1,15}$/.test(params[name]) ? params[name] : undefined;
  early("/staff", "/support/departments", "/support/services", "/record-tags?record_type=ticket");
  const project = given("project") ? await crmApi<{ data: Project }>(`/projects/${given("project")}`).then((result) => result.data).catch(() => null) : null;
  const contact = given("contact"), customer = given("customer") ?? project?.customer_account.id;
  const [contacts, staff, departments, services, tags] = await Promise.all([
    contact || customer ? crmApi<{ data: SupportContact[] }>(`/support/tickets/contacts?${new URLSearchParams(contact ? { contact } : { customer: String(customer) })}`).then((result) => result.data) : [],
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data),
    crmApi<{ data: DepartmentOption[] }>("/support/departments").then((result) => result.data),
    crmApi<{ data: SupportService[] }>("/support/services").then((result) => result.data),
    crmApi<{ data: TagUse[] }>("/record-tags?record_type=ticket").then((result) => result.data.map(({ tag }) => tag)).catch(() => []),
  ]);
  return <>
    <Link href="/admin/support" className="back-link"><ArrowLeft size={16} /> {t("Back to support tickets")}</Link>
    <div className="page-heading"><div><h1>{t("New support ticket")}</h1><p>{t("Log a request for a customer contact, for example after a phone call. They get an email and can reply in the portal.")}</p></div></div>
    <Panel className="lead-form"><NewStaffTicketForm contact={contacts.length === 1 ? contacts[0] : undefined} known={contacts} project={project?.id} staff={staff} departments={departments} services={services} tags={tags} signature={user.name} articles={can(user, "knowledge_base.view")} /></Panel>
  </>;
}
