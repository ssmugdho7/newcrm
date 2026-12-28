import Link from "@/platform/link";
import { Panel } from "@/components/ui";
import { VendorContractForm } from "@/components/purchasing/vendor-contract-forms";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { VendorContractOptions } from "@/lib/vendor-contracts";

export const generateMetadata = translatedTitle("New subcontract");

export default async function NewVendorContract({ searchParams }: { searchParams: Promise<{ vendor?: string }> }) {
  const t = await getT();
  await requirePermission("purchasing.manage");
  const { vendor } = await searchParams;
  const { data } = await crmApi<{ data: VendorContractOptions }>("/vendor-contracts/options");
  const vendorId = vendor && /^\d{1,15}$/.test(vendor) ? Number(vendor) : null;
  return <>
    <Link href="/admin/vendor-contracts" className="back-link">{t("Back to subcontracts")}</Link>
    <div className="page-heading"><div><h1>{t("New subcontract")}</h1><p>{t("It stays a draft until you send it for signature.")}</p></div></div>
    <Panel>{data.vendors.length ? <VendorContractForm options={data} vendorId={vendorId} />
      : <p>{t("Add a subcontractor on")} <Link href="/admin/vendors/new">{t("Vendors")}</Link> {t("first.")}</p>}</Panel>
  </>;
}
