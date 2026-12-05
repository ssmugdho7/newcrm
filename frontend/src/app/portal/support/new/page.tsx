import Link from "next/link";
import { Panel } from "@/components/ui";
import { NewTicketForm } from "@/components/support/forms";
import { requirePortal } from "@/lib/api";

export const metadata = { title: "New support ticket" };

export default async function NewTicket() {
  await requirePortal("support");
  return <>
    <Link href="/portal/support" className="back-link">Back to support tickets</Link>
    <div className="page-heading"><div><h1>New support ticket</h1><p>Tell us what you need help with.</p></div></div>
    <Panel className="lead-form"><NewTicketForm area="customer" /></Panel>
  </>;
}
