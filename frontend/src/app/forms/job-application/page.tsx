import { Brand } from "@/components/brand";
import { Panel } from "@/components/ui";
import { JobApplicationForm } from "@/components/applicants/application-form";
import { crmApi } from "@/lib/api";
import type { ApplicationForm } from "@/lib/job-applications";

export const metadata = { title: "Apply for a job", robots: { index: false, follow: false } };

/** Public job application (the legacy /recruitment/forms/application). Add ?embed=1 to drop the header in an iframe. */
export default async function JobApplication({ searchParams }: { searchParams: Promise<{ embed?: string }> }) {
  const embedded = (await searchParams).embed === "1";
  const { data } = await crmApi<{ data: ApplicationForm }>("/public/job-application", { authenticated: false });
  return <div className={embedded ? "lead-form-embed" : "portal"}>
    {!embedded && <header className="portal-header"><Brand /></header>}
    <main className={embedded ? undefined : "portal-main"} id="main-content">
      {!embedded && <div className="page-heading"><div><h1>Work with {data.company || "us"}</h1><p>Tell us about yourself. It takes about five minutes, and we read every application.</p></div></div>}
      <Panel className="lead-form"><JobApplicationForm form={data} /></Panel>
    </main>
  </div>;
}
