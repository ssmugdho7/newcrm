import { CheckForm } from "@/components/accounting/check-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { CheckOptions } from "@/lib/accounting";

export const generateMetadata = translatedTitle("Write a check");

export default async function NewCheck() {
  const t = await getT();
  await requirePermission("accounting.manage");
  const { meta } = await crmApi<{ meta: CheckOptions }>("/accounting/checks");
  return <>
    <div className="page-heading"><div><h1>{t("Write a check")}</h1><p>{t("The bank account goes down by the total and each line goes to its account. Print it on check paper from the next page.")}</p></div></div>
    <CheckForm options={meta} />
  </>;
}
