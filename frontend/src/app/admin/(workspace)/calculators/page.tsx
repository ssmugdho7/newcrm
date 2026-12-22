import { Calculators } from "@/components/calculators/calculators";
import { Panel } from "@/components/ui";
import { getT, requireUser, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Calculators");

export default async function CalculatorsPage() {
  const t = await getT();
  await requireUser("staff");
  return <div className="delivery-stack">
    <div className="page-heading"><div><p className="eyebrow">{t("Estimating")}</p><h1>{t("Calculators")}</h1>
      <p>{t("Work out materials on site: area, roofing squares, concrete, paint and drywall. In an estimate or invoice,")} <strong>{t("Calculators")}</strong> {t("under the lines adds the result as a line.")}</p></div></div>
    <Panel className="calc-panel"><Calculators /></Panel>
  </div>;
}
