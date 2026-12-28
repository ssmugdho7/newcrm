import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { GroupRow, NewGroupForm, type CustomerGroup } from "@/components/customers/assignments";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Customer groups");

export default async function CustomerGroupsPage() {
  const t = await getT();
  await requirePermission("customers.manage");
  const groups = (await crmApi<{ data: CustomerGroup[] }>("/customer-groups")).data;
  return <>
    <Link className="back-link" href="/admin/customers"><ArrowLeft size={16} /> {t("Back to customers")}</Link>
    <div className="page-heading"><div><p className="eyebrow">{t("Relationships")}</p><h1>{t("Customer groups")}</h1><p>{t("Sort customers into groups, then filter the customer list by group.")}</p></div></div>
    <Panel><NewGroupForm /></Panel>
    <Panel><h2>{t("Groups")}</h2>
      {groups.length ? <ul className="tax-rate-list">{groups.map((group) => <GroupRow key={group.id} group={group} />)}</ul>
        : <div className="empty-state"><p>{t("No groups yet.")}</p></div>}
    </Panel>
  </>;
}
