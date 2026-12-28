import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { getT, requirePermission, translatedTitle } from "@/lib/api";
import { ContactForm } from "../../../_components/forms";
import { fetchAccount, validId } from "../../../_components/server";

export const generateMetadata = translatedTitle("New contact");
export default async function NewContactPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("customers.manage");
  const account = await fetchAccount(validId((await params).id));
  return <>
    <Link className="back-link" href={`/admin/customers/${account.id}?tab=contacts`}><ArrowLeft size={16} /> {t("Back to customer")}</Link>
    <div className="page-heading"><div><h1>{t("New contact")}</h1><p>{account.name}</p></div></div>
    <ContactForm customerId={account.id} primary={!account.primary_contact} />
  </>;
}
