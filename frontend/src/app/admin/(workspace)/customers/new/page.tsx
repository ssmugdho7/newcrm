import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { getT, requirePermission, translatedTitle } from "@/lib/api";
import { AccountForm } from "../_components/forms";
import { fetchGroups } from "../_components/server";

export const generateMetadata = translatedTitle("New customer");
export default async function NewCustomerPage() {
  const t = await getT();
  await requirePermission("customers.manage");
  return <>
    <Link className="back-link" href="/admin/customers"><ArrowLeft size={16} /> {t("Back to customers")}</Link>
    <div className="page-heading"><div><h1>{t("New customer")}</h1><p>{t("Add a household or business. You can add contacts after saving.")}</p></div></div>
    <AccountForm groups={await fetchGroups()} />
  </>;
}
