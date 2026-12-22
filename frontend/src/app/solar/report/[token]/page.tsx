import { notFound } from "next/navigation";
import { SolarPublicShell, pageLocale } from "@/components/solar/public-shell";
import { SolarReportBody } from "@/components/solar/solar-report";
import { Panel } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import { translatorFor } from "@/lib/i18n-dictionary";
import type { SolarReport } from "@/lib/solar";

export const metadata = { title: "Your solar estimate", robots: { index: false, follow: false } };

/** A customer's solar report from its private link (legacy /solar_pro/portal/{token}). */
export default async function SolarReportPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{48}$/.test(token)) notFound();
  const locale = pageLocale((await searchParams).lang);
  const t = translatorFor(locale);
  const report = await crmApi<{ data: SolarReport }>(`/public/solar/reports/${token}`, { authenticated: false }).then((response) => response.data).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  return <SolarPublicShell locale={locale} path={`/solar/report/${token}`}>
    <div className="page-heading"><div><p className="eyebrow">{t("Your solar estimate")}</p><h1>{t("{name}, here is what solar can do for your home", { name: report.first_name })}</h1><p>{report.address}</p></div></div>
    <Panel><SolarReportBody report={report} t={t} /></Panel>
    <Panel className="lead-form"><h2>{t("Next step")}</h2>
      <p>{t("{company} will contact you to go over this estimate and visit your roof.", { company: report.company.name })}
        {(report.company.phone || report.company.email) && <> {t("You can also reach us at")} {report.company.phone && <a href={`tel:${report.company.phone.replace(/[^\d+]/g, "")}`}>{report.company.phone}</a>}
          {report.company.phone && report.company.email && ` ${t("or")} `}{report.company.email && <a href={`mailto:${report.company.email}`}>{report.company.email}</a>}.</>}</p>
    </Panel>
  </SolarPublicShell>;
}
