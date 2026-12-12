import Link from "next/link";
import { TemplateForm } from "@/components/agreements/template-form";
import { requirePermission } from "@/lib/api";

export const metadata = { title: "New template" };

export default async function NewAgreementTemplate({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await requirePermission("sales.manage");
  const kind = (await searchParams).kind === "proposal" ? "proposal" : "contract";
  return <>
    <Link href={`/admin/agreements/templates?kind=${kind}`} className="back-link">Back to templates</Link>
    <div className="page-heading"><div><h1>New {kind} template</h1><p>Write it once, then start any {kind} from it.</p></div></div>
    <TemplateForm kind={kind} />
  </>;
}
