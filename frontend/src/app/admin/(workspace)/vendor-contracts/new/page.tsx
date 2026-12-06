import Link from "next/link";
import { Panel } from "@/components/ui";
import { VendorContractForm } from "@/components/purchasing/vendor-contract-forms";
import { crmApi, requirePermission } from "@/lib/api";
import type { VendorContractOptions } from "@/lib/vendor-contracts";

export const metadata = { title: "New subcontract" };

export default async function NewVendorContract({ searchParams }: { searchParams: Promise<{ vendor?: string }> }) {
  await requirePermission("purchasing.manage");
  const { vendor } = await searchParams;
  const { data } = await crmApi<{ data: VendorContractOptions }>("/vendor-contracts/options");
  const vendorId = vendor && /^\d{1,15}$/.test(vendor) ? Number(vendor) : null;
  return <>
    <Link href="/admin/vendor-contracts" className="back-link">Back to subcontracts</Link>
    <div className="page-heading"><div><h1>New subcontract</h1><p>It stays a draft until you send it for signature.</p></div></div>
    <Panel>{data.vendors.length ? <VendorContractForm options={data} vendorId={vendorId} />
      : <p>Add a subcontractor on <Link href="/admin/vendors/new">Vendors</Link> first.</p>}</Panel>
  </>;
}
