import { notFound, redirect } from "@/platform/navigation";

/** The statement is a tab of the customer page. Older links and bookmarks still arrive. */
export default async function CustomerStatement({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { from, to } = await searchParams;
  redirect(`/admin/customers/${id}?${new URLSearchParams({ tab: "statement", ...(from ? { from } : {}), ...(to ? { to } : {}) })}`);
}
