import { Brand } from "@/components/brand";
import { Panel } from "@/components/ui";
import { VendorApplicationForm } from "@/components/purchasing/vendor-application";
import { crmApi } from "@/lib/api";

export const metadata = { title: "Apply as a subcontractor", robots: { index: false, follow: false } };

/** Public subcontractor application. It can be linked to or embedded in an iframe (add ?embed=1 to drop the header). */
export default async function SubcontractorApplication({ searchParams }: { searchParams: Promise<{ embed?: string }> }) {
  const embedded = (await searchParams).embed === "1";
  const { data } = await crmApi<{ data: { company: string } }>("/public/vendor-application", { authenticated: false })
    .catch(() => ({ data: { company: "" } }));
  return <div className={embedded ? "lead-form-embed" : "portal"}>
    {!embedded && <header className="portal-header"><Brand /></header>}
    <main className={embedded ? undefined : "portal-main"} id="main-content">
      {!embedded && <div className="page-heading"><div><h1>Work with {data.company || "us"}</h1><p>Tell us about your company. The team reviews every application and will contact you.</p></div></div>}
      <Panel className="lead-form"><VendorApplicationForm /></Panel>
    </main>
  </div>;
}
