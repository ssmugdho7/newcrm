import Link from "next/link";
import { VendorForm } from "@/components/purchasing/vendor-form";
import { requirePermission } from "@/lib/api";

export const metadata = { title: "Add vendor" };

export default async function NewVendor() {
  await requirePermission("purchasing.manage");
  return <>
    <Link href="/admin/vendors" className="back-link">Back to subcontractors and suppliers</Link>
    <div className="page-heading"><div><h1>Add a vendor</h1><p>A subcontractor who does work for you, or a supplier you buy materials from.</p></div></div>
    <VendorForm />
  </>;
}
