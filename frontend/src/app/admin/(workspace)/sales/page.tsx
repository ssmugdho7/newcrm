import { redirect } from "@/platform/navigation";

const views: Record<string, string> = {
  estimates: "/admin/estimates", credits: "/admin/credit-notes", due: "/admin/invoices?state=unpaid_any", overdue: "/admin/invoices?state=overdue", paid: "/admin/invoices?state=paid", drafts: "/admin/invoices?state=draft",
};

/** Estimates, invoices and credit notes each have their own page now. Bookmarks of the one they shared still land well. */
export default async function Sales({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  redirect(typeof view === "string" && Object.hasOwn(views, view) ? views[view] : "/admin/invoices");
}
