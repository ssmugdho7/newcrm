import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Pencil } from "lucide-react";
import { ArticleBody, GroupSwatch } from "@/components/knowledge-base/reader";
import { buttonClass, Panel } from "@/components/ui";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { can } from "@/lib/crm";
import type { KbArticle } from "@/lib/knowledge-base";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Article" };

export default async function Article({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("knowledge_base.view");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data: article } = await crmApi<{ data: KbArticle }>(`/knowledge-base/articles/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/knowledge-base" className="back-link">Back to the knowledge base</Link>
    <div className="page-heading"><div><h1>{article.subject}</h1>
      <p className="kb-meta"><span className="kb-group-name"><GroupSwatch color={article.group.color} />{article.group.name}</span>
        {article.public ? <span className="pill pill-completed">Public</span> : article.staff_only ? <span className="pill">Staff only</span> : <span className="pill pill-draft">{article.active ? "Group hidden" : "Draft"}</span>}
        <span className="muted">{article.views.toLocaleString("en-US")} views{article.updated_at && ` · updated ${formatDay(article.updated_at.slice(0, 10))}`}</span></p></div>
      <span className="heading-actions">
        {article.public && <Link href={`/knowledge-base/article/${article.slug}`} className={buttonClass()} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden="true" />Public page</Link>}
        {can(user, "knowledge_base.manage") && <Link href={`/admin/knowledge-base/${article.id}/edit`} className={buttonClass({ variant: "primary" })}><Pencil size={16} aria-hidden="true" />Edit</Link>}
      </span></div>
    <Panel className="kb-article"><ArticleBody html={article.body ?? ""} /></Panel>
  </>;
}
