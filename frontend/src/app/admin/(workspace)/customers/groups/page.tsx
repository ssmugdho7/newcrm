import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { GroupRow, NewGroupForm, type CustomerGroup } from "@/components/customers/assignments";
import { crmApi, requirePermission } from "@/lib/api";

export const metadata = { title: "Customer groups" };

export default async function CustomerGroupsPage() {
  await requirePermission("customers.manage");
  const groups = (await crmApi<{ data: CustomerGroup[] }>("/customer-groups")).data;
  return <>
    <Link className="back-link" href="/admin/customers"><ArrowLeft size={16} /> Back to customers</Link>
    <div className="page-heading"><div><p className="eyebrow">Relationships</p><h1>Customer groups</h1><p>Sort customers into groups, then filter the customer list by group.</p></div></div>
    <Panel><NewGroupForm /></Panel>
    <Panel><h2>Groups</h2>
      {groups.length ? <ul className="tax-rate-list">{groups.map((group) => <GroupRow key={group.id} group={group} />)}</ul>
        : <div className="empty-state"><p>No groups yet.</p></div>}
    </Panel>
  </>;
}
