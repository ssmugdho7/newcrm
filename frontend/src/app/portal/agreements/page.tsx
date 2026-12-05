import { AgreementList } from "@/components/agreements/agreement-view";
import { crmApi, requirePortal } from "@/lib/api";
import type { Agreement } from "@/lib/agreements";
import type { Page } from "@/lib/crm";

export const metadata = { title: "Agreements" };

export default async function PortalAgreements({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requirePortal("contracts", "proposals");
  const { page } = await searchParams;
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const records = await crmApi<Page<Agreement>>(`/portal/agreements?page=${number}`);
  const waiting = records.data.filter((item) => item.can_answer).length;
  return <>
    <div className="page-heading"><div><h1>Agreements</h1><p>Contracts and proposals for your account.{waiting > 0 && <> <strong>{waiting} waiting for your signature.</strong></>}</p></div></div>
    <AgreementList records={records} base="/portal/agreements" />
  </>;
}
