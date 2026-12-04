import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/api";
import { ContactForm } from "../../../_components/forms";
import { fetchAccount, validId } from "../../../_components/server";

export const metadata = { title: "New contact" };
export default async function NewContactPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("customers.manage");
  const account = await fetchAccount(validId((await params).id));
  return <>
    <Link className="back-link" href={`/admin/customers/${account.id}`}><ArrowLeft size={16} /> Back to customer</Link>
    <div className="page-heading"><div><h1>New contact</h1><p>{account.name}</p></div></div>
    <ContactForm customerId={account.id} />
  </>;
}
