import { notFound } from "@/platform/navigation";
import { Brand } from "@/components/brand";
import { Panel } from "@/components/ui";
import { PublicLeadFormFields } from "@/components/lead-forms/public-lead-form";
import { ApiError, crmApi } from "@/lib/api";
import { formKeyPattern, type PublicLeadForm } from "@/lib/lead-forms";

export const metadata = { title: "Contact us", robots: { index: false, follow: false } };

/** Public web-to-lead form. It can be linked to or embedded in an iframe (add ?embed=1 to drop the header). */
export default async function LeadFormPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { key } = await params;
  const embedded = (await searchParams).embed === "1";
  if (!formKeyPattern.test(key)) notFound();
  const { data } = await crmApi<{ data: PublicLeadForm }>(`/public/lead-forms/${key}`, { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  return <div className={embedded ? "lead-form-embed" : "portal"}>
    {!embedded && <header className="portal-header"><Brand /></header>}
    <main className={embedded ? undefined : "portal-main"} id="main-content">
      {!embedded && <div className="page-heading"><div><h1>{data.name}</h1><p>Leave your details and the team will get back to you.</p></div></div>}
      <Panel className="lead-form"><PublicLeadFormFields formKey={key} form={data} /></Panel>
    </main>
  </div>;
}
