import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArrowLeft } from "lucide-react";
import { EmailTemplateEditor } from "@/components/email-templates/editor";
import { ApiError, crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import { emailLocale, localeNames, templateKey, type EmailTemplate } from "@/lib/email-templates";

export const generateMetadata = translatedTitle("Edit email wording");

const notices: Record<string, string> = { saved: "Saved. The next email of this kind uses this wording.", reset: "Back to the standard wording." };

export default async function EmailTemplatePage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ done?: string; lang?: string }> }) {
  const t = await getT();
  await requireAdmin();
  const key = templateKey((await params).key);
  const { done, lang } = await searchParams;
  const locale = emailLocale(lang);
  if (!key) notFound();
  const { data } = await crmApi<{ data: EmailTemplate }>(`/email-templates/${key}${locale === "es" ? "?locale=es" : ""}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) notFound();
    throw error;
  });
  return <div className="delivery-stack">
    <Link className="back-link" href="/admin/email-templates"><ArrowLeft size={16} aria-hidden="true" /> {t("Back to email wording")}</Link>
    <div className="page-heading"><div><p className="eyebrow">{t(data.group)}</p><h1>{t(data.label)}</h1><p>{t(data.description)}</p></div></div>
    {(data.locales?.length ?? 1) > 1 && <nav className="segmented" aria-label={t("Email language")}>
      {(data.locales ?? ["en"]).map((code) => <Link key={code} href={`/admin/email-templates/${key}${code === "es" ? "?lang=es" : ""}`} aria-current={code === data.locale ? "page" : undefined}>{t(localeNames[code])}</Link>)}
    </nav>}
    {data.locale === "es" && <p className="muted">{t("Sent to people whose language is Spanish. Everyone else gets the English wording.")}</p>}
    {done && notices[done] && <p className="notice success" role="status">{t(notices[done])}</p>}
    <EmailTemplateEditor key={`${data.locale}-${data.updated_at}-${data.customized}`} template={data} />
  </div>;
}
