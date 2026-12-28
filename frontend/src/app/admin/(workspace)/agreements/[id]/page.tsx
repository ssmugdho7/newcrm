import { notFound, redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { agreementHref, type Agreement } from "@/lib/agreements";

/** Notifications and older links only know the number; this opens the contract or the proposal. */
export default async function AgreementLink({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  await requirePermission("sales.view");
  const { id } = await params;
  const { tab } = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: Agreement }>(`/agreements/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  redirect(`${agreementHref(data)}${typeof tab === "string" && /^[a-z]{1,20}$/.test(tab) ? `?tab=${tab}` : ""}`);
}
