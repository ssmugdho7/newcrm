import Link from "@/platform/link";
import { VendorForm } from "@/components/purchasing/vendor-form";
import { getT, requirePermission, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Add vendor");

export default async function NewVendor() {
  const t = await getT();
  await requirePermission("purchasing.manage");
  return <>
    <Link href="/admin/vendors" className="back-link">{t("Back to subcontractors and suppliers")}</Link>
    <div className="page-heading"><div><h1>{t("Add a vendor")}</h1><p>{t("A subcontractor who does work for you, or a supplier you buy materials from.")}</p></div></div>
    <VendorForm />
  </>;
}
