import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EmailTemplateEditor } from "@/components/email-templates/editor";
import { ApiError, crmApi, requireAdmin } from "@/lib/api";
import { templateKey, type EmailTemplate } from "@/lib/email-templates";

export const metadata = { title: "Edit email wording" };

const notices: Record<string, string> = { saved: "Saved. The next email of this kind uses this wording.", reset: "Back to the standard wording." };

export default async function EmailTemplatePage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ done?: string }> }) {
  await requireAdmin();
  const key = templateKey((await params).key);
  const { done } = await searchParams;
  if (!key) notFound();
  const { data } = await crmApi<{ data: EmailTemplate }>(`/email-templates/${key}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <div className="delivery-stack">
    <Link className="back-link" href="/admin/email-templates"><ArrowLeft size={16} aria-hidden="true" /> Back to email wording</Link>
    <div className="page-heading"><div><p className="eyebrow">{data.group}</p><h1>{data.label}</h1><p>{data.description}</p></div></div>
    {done && notices[done] && <p className="notice success" role="status">{notices[done]}</p>}
    <EmailTemplateEditor key={`${data.updated_at}-${data.customized}`} template={data} />
  </div>;
}
