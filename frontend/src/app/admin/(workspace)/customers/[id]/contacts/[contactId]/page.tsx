import { CustomFields } from "@/components/custom-fields/custom-fields";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/api";
import { ContactForm } from "../../../_components/forms";
import { fetchAccount, fetchContact, validId } from "../../../_components/server";

export const metadata = { title: "Edit contact" };
export default async function ContactPage({ params }: { params: Promise<{ id: string; contactId: string }> }) {
  await requirePermission("customers.manage");
  const { id, contactId } = await params;
  const customerId = validId(id);
  const [account, contact] = await Promise.all([fetchAccount(customerId), fetchContact(customerId, validId(contactId))]);
  return <>
    <Link className="back-link" href={`/admin/customers/${customerId}`}><ArrowLeft size={16} /> Back to customer</Link>
    <div className="page-heading"><div><h1>Edit contact</h1><p>{account.name}</p></div></div>
    <ContactForm customerId={customerId} contact={contact} />
    <CustomFields type="contact" id={contact.id} />
  </>;
}
