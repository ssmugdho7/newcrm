import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Pencil } from "lucide-react";
import { ArticleBody, GroupSwatch } from "@/components/knowledge-base/reader";
import { buttonClass, Panel } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import type { KbArticle } from "@/lib/knowledge-base";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Article");

export default async function Article({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requirePermission("knowledge_base.view");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data: article } = await crmApi<{ data: KbArticle }>(`/knowledge-base/articles/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/knowledge-base" className="back-link">{t("Back to the knowledge base")}</Link>
    <div className="page-heading"><div><h1>{article.subject}</h1>
      <p className="kb-meta"><span className="kb-group-name"><GroupSwatch color={article.group.color} />{article.group.name}</span>
        {article.public ? <span className="pill pill-completed">{t("Public")}</span> : article.staff_only ? <span className="pill">{t("Staff only")}</span> : <span className="pill pill-draft">{article.active ? t("Group hidden") : t("Draft")}</span>}
        <span className="muted">{t("{views} views", { views: article.views.toLocaleString("en-US") })}{article.updated_at && ` · ${t("updated {date}", { date: formatDay(article.updated_at.slice(0, 10), undefined, t.locale) })}`}</span></p></div>
      <span className="heading-actions">
        {article.public && <Link href={`/knowledge-base/article/${article.slug}`} className={buttonClass()} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden="true" />{t("Public page")}</Link>}
        {can(user, "knowledge_base.manage") && <Link href={`/admin/knowledge-base/${article.id}/edit`} className={buttonClass({ variant: "primary" })}><Pencil size={16} aria-hidden="true" />{t("Edit")}</Link>}
      </span></div>
    <Panel className="kb-article"><ArticleBody html={article.body ?? ""} /></Panel>
  </>;
}
