import Link from "next/link";
import { notFound } from "next/navigation";
import { SalesControls, SalesForm } from "@/components/sales/sales-form";
import { SalesDetail } from "@/components/sales/sales-view";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { salesLabels, type SalesDocument } from "@/lib/sales";

export default async function SalesDocumentDetail({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("sales.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: SalesDocument }>(`/sales/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/sales" className="back-link">Back to sales documents</Link>
    <div className="page-heading"><div><p className="eyebrow">{data.number} · {salesLabels[data.status]}</p><h1>{data.title}</h1><p>{data.customer?.name}</p></div></div>
    <SalesDetail document={data} />
    <SalesControls key={data.revision} document={data} />
    {data.status === "draft" && <SalesForm document={data} />}
  </>;
}
