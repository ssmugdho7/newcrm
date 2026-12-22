import Link from "next/link";
import { Button, Panel } from "@/components/ui";
import { NewTicketForm } from "@/components/support/forms";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import type { DepartmentOption, SupportContact } from "@/lib/support";

export const generateMetadata = translatedTitle("New support ticket");

export default async function NewStaffTicket({ searchParams }: { searchParams: Promise<{ q?: string | string[]; contact?: string | string[] }> }) {
  const t = await getT();
  await requirePermission("support.manage");
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.slice(0, 100) : "";
  const contact = typeof query.contact === "string" && /^\d{1,15}$/.test(query.contact) ? Number(query.contact) : undefined;
  const [contacts, staff, departments] = await Promise.all([
    crmApi<{ data: SupportContact[] }>(`/support/tickets/contacts?${new URLSearchParams({ q })}`),
    crmApi<{ data: StaffMember[] }>("/staff"),
    crmApi<{ data: DepartmentOption[] }>("/support/departments"),
  ]);
  return <>
    <Link href="/admin/support" className="back-link">{t("Back to support tickets")}</Link>
    <div className="page-heading"><div><h1>{t("New support ticket")}</h1><p>{t("Log a request for a customer contact, for example after a phone call. They get an email and can reply in the portal.")}</p></div></div>
    <Panel className="lead-form">
      <form action="/admin/support/new" className="filter-bar" role="search">
        <label className="visually-hidden" htmlFor="contact-search">{t("Find a contact")}</label>
        <input id="contact-search" name="q" type="search" placeholder={t("Find a contact by name or email")} defaultValue={q} maxLength={100} />
        <Button>{t("Search")}</Button>
      </form>
      {contacts.data.length ? <NewTicketForm area="staff" contacts={contacts.data} staff={staff.data} contactId={contact} departments={departments.data} />
        : <p className="notice">{t("No active customer contacts match. Try another search.")}</p>}
    </Panel>
  </>;
}
