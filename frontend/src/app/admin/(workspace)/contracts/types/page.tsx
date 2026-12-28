import Link from "@/platform/link";
import { ContractTypeRow, NewContractType } from "@/components/agreements/contract-types";
import { Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { NamedRef } from "@/lib/agreements";
import { can } from "@/lib/crm";

export const generateMetadata = translatedTitle("Contract types");

export default async function ContractTypes() {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const editable = can(user, "sales.manage");
  const { data } = await crmApi<{ data: (NamedRef & { agreements_count: number })[] }>("/contract-types");
  return <>
    <Link href="/admin/contracts" className="back-link">{t("Back to contracts")}</Link>
    <div className="page-heading"><div><h1>{t("Contract types")}</h1><p>{t("The kinds of work you write contracts for. They sort the list and the charts.")}</p></div></div>
    <Panel className="work-panel contract-types">
      {editable && <NewContractType />}
      {data.length ? <ul>{data.map((type) => <ContractTypeRow key={`${type.id}-${type.name}`} type={type} editable={editable} />)}</ul> : <p className="work-empty">{t("No contract types yet.")}</p>}
    </Panel>
  </>;
}
