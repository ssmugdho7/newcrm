import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/api";
import { AccountForm } from "../_components/forms";

export const metadata = { title: "New customer" };
export default async function NewCustomerPage() {
  await requirePermission("customers.manage");
  return <>
    <Link className="back-link" href="/admin/customers"><ArrowLeft size={16} /> Back to customers</Link>
    <div className="page-heading"><div><h1>New customer</h1><p>Add a household or business. You can add contacts after saving.</p></div></div>
    <AccountForm />
  </>;
}
