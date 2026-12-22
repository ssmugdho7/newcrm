import { SolarEstimateForm } from "@/components/solar/public-forms";
import { SolarPublicShell, pageLocale } from "@/components/solar/public-shell";
import { Panel } from "@/components/ui";
import { crmApi } from "@/lib/api";
import { translatorFor } from "@/lib/i18n-dictionary";
import type { SolarCalculator } from "@/lib/solar";

export const metadata = { title: "Solar savings estimate", robots: { index: false, follow: false } };

/** The public solar calculator (legacy /solar_pro/estimate). Off until turned on in Solar settings. */
export default async function SolarCalculatorPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const locale = pageLocale((await searchParams).lang);
  const t = translatorFor(locale);
  const calculator = await crmApi<{ data: SolarCalculator }>("/public/solar/calculator", { authenticated: false }).then((response) => response.data).catch(() => null);
  return <SolarPublicShell locale={locale} path="/forms/solar">
    <div className="page-heading"><div><p className="eyebrow">{t("Solar")}</p><h1>{t("How much could solar save you?")}</h1>
      <p>{calculator ? t("Tell us about your home and your electric bill. {company} looks at your roof and shows the system size, price and savings in a minute.", { company: calculator.company })
        : t("The solar calculator isn't available right now. Please call or email us for an estimate.")}</p></div></div>
    {calculator && <Panel className="lead-form"><SolarEstimateForm calculator={calculator} /></Panel>}
  </SolarPublicShell>;
}
