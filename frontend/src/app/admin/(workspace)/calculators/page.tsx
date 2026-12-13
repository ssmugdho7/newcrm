import { Calculators } from "@/components/calculators/calculators";
import { Panel } from "@/components/ui";
import { requireUser } from "@/lib/api";

export const metadata = { title: "Calculators" };

export default async function CalculatorsPage() {
  await requireUser("staff");
  return <div className="delivery-stack">
    <div className="page-heading"><div><p className="eyebrow">Estimating</p><h1>Calculators</h1>
      <p>Work out materials on site: area, roofing squares, concrete, paint and drywall. In an estimate or invoice, <strong>Calculators</strong> under the lines adds the result as a line.</p></div></div>
    <Panel className="calc-panel"><Calculators /></Panel>
  </div>;
}
