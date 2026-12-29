import { CustomFields } from "@/components/custom-fields/custom-fields";
import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { ContactForm } from "../../../_components/forms";
import { fetchAccount, fetchContact, validId } from "../../../_components/server";

export const generateMetadata = translatedTitle("Edit contact");
export default async function ContactPage({ params }: { params: Promise<{ id: string; contactId: string }> }) {
  const t = await getT();
  await requirePermission("customers.manage");
  const { id, contactId } = await params;
  const customerId = validId(id);
  early(`/custom-field-values?record_type=contact&record_id=${validId(contactId)}`);
  const [account, contact] = await Promise.all([fetchAccount(customerId), fetchContact(customerId, validId(contactId))]);
  return <>
    <Link className="back-link" href={`/admin/customers/${customerId}?tab=contacts`}><ArrowLeft size={16} /> {t("Back to customer")}</Link>
    <div className="page-heading"><div><h1>{t("Edit contact")}</h1><p>{account.name}</p></div></div>
    <ContactForm customerId={customerId} contact={contact} primary={account.primary_contact?.id === contact.id} />
    <CustomFields type="contact" id={contact.id} />
  </>;
}
