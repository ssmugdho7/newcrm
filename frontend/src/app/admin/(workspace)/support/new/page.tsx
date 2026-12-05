import Link from "next/link";
import { Button, Panel } from "@/components/ui";
import { NewTicketForm } from "@/components/support/forms";
import { crmApi, requirePermission } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import type { DepartmentOption, SupportContact } from "@/lib/support";

export const metadata = { title: "New support ticket" };

export default async function NewStaffTicket({ searchParams }: { searchParams: Promise<{ q?: string | string[]; contact?: string | string[] }> }) {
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
    <Link href="/admin/support" className="back-link">Back to support tickets</Link>
    <div className="page-heading"><div><h1>New support ticket</h1><p>Log a request for a customer contact, for example after a phone call. They get an email and can reply in the portal.</p></div></div>
    <Panel className="lead-form">
      <form action="/admin/support/new" className="filter-bar" role="search">
        <label className="visually-hidden" htmlFor="contact-search">Find a contact</label>
        <input id="contact-search" name="q" type="search" placeholder="Find a contact by name or email" defaultValue={q} maxLength={100} />
        <Button>Search</Button>
      </form>
      {contacts.data.length ? <NewTicketForm area="staff" contacts={contacts.data} staff={staff.data} contactId={contact} departments={departments.data} />
        : <p className="notice">No active customer contacts match. Try another search.</p>}
    </Panel>
  </>;
}
