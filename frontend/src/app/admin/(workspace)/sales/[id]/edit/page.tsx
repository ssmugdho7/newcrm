import Link from "@/platform/link";
import { notFound, redirect } from "@/platform/navigation";
import { SalesForm } from "@/components/sales/sales-form";
import { ApiError, crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { salesLabels, type SalesDocument, type SalesOptions, type SalesSettings } from "@/lib/sales";

export const generateMetadata = translatedTitle("Edit sales document");

export default async function EditSalesDocument({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  early("/sales/settings");
  const { data } = await crmApi<{ data: SalesDocument }>(`/sales/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  // Void, accepted and invoiced documents are a record of what happened.
  if (data.status === "void" || data.answer === "accepted" || (data.status === "published" && data.converted_invoice)) redirect(`/admin/sales/${id}`);
  const [settings, options] = await Promise.all([
    crmApi<{ data: SalesSettings }>("/sales/settings"),
    crmApi<{ data: SalesOptions }>(`/sales/options${data.customer ? `?customer=${data.customer.id}` : ""}`),
  ]);
  return <>
    <Link href={`/admin/sales/${id}`} className="back-link">{t("Back to {title}", { title: data.number })}</Link>
    <div className="page-heading"><div><p className="eyebrow">{t(salesLabels[data.kind])} {data.number}</p><h1>{t("Edit {title}", { title: data.title })}</h1></div></div>
    <SalesForm key={data.revision} document={data} taxes={settings.data.taxes} options={options.data} />
  </>;
}
