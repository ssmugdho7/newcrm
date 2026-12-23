import Link from "next/link";
import { ProjectForm } from "@/components/delivery/forms";
import { DeliveryPanel } from "@/components/delivery/list";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { deliveryRecord } from "@/lib/delivery-api";
import { agreementHref, type Agreement } from "@/lib/agreements";
import { can, type StaffMember } from "@/lib/crm";

export const generateMetadata = translatedTitle("New project");
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ agreement?: string }> }) {
  const t = await getT();
  const user = await requirePermission("projects.manage");
  const { agreement: rawAgreement } = await searchParams;
  // "Convert to project" on a contract or proposal fills in what it already says.
  const agreement = /^\d{1,15}$/.test(rawAgreement ?? "") && can(user, "sales.manage") ? await crmApi<{ data: Agreement }>(`/agreements/${rawAgreement}`).then((result) => result.data).catch(() => null) : null;
  const from = agreement?.customer ? { id: agreement.id, customer: agreement.customer.id, title: agreement.title, description: agreement.description, starts_on: agreement.starts_on } : undefined;
  const [staff, accounts] = await Promise.all([
    deliveryRecord<StaffMember[]>("/staff"),
    deliveryRecord<StaffMember[]>("/project-account-options"),
  ]);
  return <>{agreement ? <Link href={agreementHref(agreement)} className="back-link">{t("Back to {title}", { title: agreement.title })}</Link> : <Link href="/admin/projects" className="back-link">{t("Back to projects")}</Link>}
    <div className="page-heading"><div><h1>{t("New project")}</h1><p>{t("Choose a customer account and project team.")}</p></div></div>
    <DeliveryPanel>{accounts.length ? <ProjectForm accounts={accounts} staff={staff} from={from} /> : <p>{t("Create a customer account before starting a project.")}</p>}</DeliveryPanel>
  </>;
}
