import Link from "@/platform/link";
import { TemplateForm } from "@/components/agreements/template-form";
import { getT, requirePermission, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("New template");

export default async function NewAgreementTemplate({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const kind = (await searchParams).kind === "proposal" ? "proposal" : "contract";
  return <>
    <Link href={`/admin/agreements/templates?kind=${kind}`} className="back-link">{t("Back to templates")}</Link>
    <div className="page-heading"><div><h1>{t("New {kind} template", { kind })}</h1><p>{t("Write it once, then start any {kind} from it.", { kind })}</p></div></div>
    <TemplateForm kind={kind} />
  </>;
}
