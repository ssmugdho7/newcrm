import { AgreementList } from "@/components/agreements/agreement-view";
import { crmApi, getT, requirePortal, translatedTitle } from "@/lib/api";
import type { Agreement } from "@/lib/agreements";
import type { Page } from "@/lib/crm";

export const generateMetadata = translatedTitle("Agreements");

export default async function PortalAgreements({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requirePortal("contracts", "proposals");
  const t = await getT();
  const { page } = await searchParams;
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const records = await crmApi<Page<Agreement>>(`/portal/agreements?page=${number}`);
  const waiting = records.data.filter((item) => item.can_answer).length;
  return <>
    <div className="page-heading"><div><h1>{t("Agreements")}</h1><p>{t("Contracts and proposals for your account.")}{waiting > 0 && <> <strong>{t("{count} waiting for your signature.", { count: waiting })}</strong></>}</p></div></div>
    <AgreementList records={records} base="/portal/agreements" t={t} />
  </>;
}
