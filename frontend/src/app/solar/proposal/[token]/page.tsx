import { notFound } from "next/navigation";
import { SolarAnswerForm, SolarPublicComment } from "@/components/solar/public-forms";
import { SolarPublicShell, pageLocale } from "@/components/solar/public-shell";
import { SolarReportBody } from "@/components/solar/solar-report";
import { Panel } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import { intlLocale } from "@/lib/i18n";
import { translatorFor } from "@/lib/i18n-dictionary";
import type { PublicSolarProposal } from "@/lib/solar";

export const metadata = { title: "Your solar proposal", robots: { index: false, follow: false } };

/** A solar proposal from its private link (legacy /solar_pro/proposal/{token}): the numbers, accept or decline, and questions. */
export default async function SolarProposalPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{48}$/.test(token)) notFound();
  const locale = pageLocale((await searchParams).lang);
  const t = translatorFor(locale);
  const proposal = await crmApi<{ data: PublicSolarProposal }>(`/public/solar/proposals/${token}`, { authenticated: false }).then((response) => response.data).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  const when = (value: string | null) => value ? new Date(value).toLocaleDateString(intlLocale(locale), { dateStyle: "long", timeZone: "America/New_York" }) : "";
  const status = proposal.status === "accepted" ? t("You accepted this proposal on {date}. Thank you!", { date: when(proposal.accepted_at) })
    : proposal.status === "declined" ? t("You declined this proposal on {date}.", { date: when(proposal.declined_at) })
    : proposal.open ? (proposal.expires_on ? t("This proposal is open until {date}.", { date: when(`${proposal.expires_on}T12:00:00`) }) : null)
    : t("This proposal has expired. Contact us and we'll prepare a new one.");
  return <SolarPublicShell locale={locale} path={`/solar/proposal/${token}`}>
    <div className="page-heading"><div><p className="eyebrow">{proposal.report.company.name}</p><h1>{proposal.title}</h1><p>{proposal.report.address}</p></div></div>
    {status && <p className={`notice ${proposal.status === "accepted" ? "success" : ""}`} role="status">{status}</p>}
    <Panel><SolarReportBody report={proposal.report} t={t} /></Panel>
    {proposal.open && <Panel className="lead-form"><h2>{t("Your answer")}</h2><SolarAnswerForm token={token} /></Panel>}
    <Panel className="lead-form">
      <h2>{t("Questions")}</h2>
      {proposal.comments.length ? <ol className="solar-comments">{proposal.comments.map((comment) => <li key={comment.id} className={comment.staff ? "staff" : "customer"}>
        <p><strong>{comment.author}</strong> <small className="muted">{when(comment.created_at)}</small></p><p>{comment.body}</p></li>)}</ol>
        : <p className="muted">{t("Ask anything about this proposal. We'll answer here.")}</p>}
      <SolarPublicComment token={token} />
    </Panel>
  </SolarPublicShell>;
}
