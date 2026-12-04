import Link from "next/link";
import { notFound } from "next/navigation";
import { SalesDetail } from "@/components/sales/sales-view";
import { ApiError, crmApi, requireUser } from "@/lib/api";
import { salesLabels, type SalesDocument } from "@/lib/sales";

export default async function CustomerDocument({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("customer");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: SalesDocument }>(`/portal/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <main id="main-content" className="portal-main"><Link href="/portal/documents" className="back-link">Back to documents</Link>
    <div className="page-heading"><div><p className="eyebrow">{data.number} · {salesLabels[data.status]}</p><h1>{data.title}</h1></div></div>
    <SalesDetail document={data} />
  </main>;
}
