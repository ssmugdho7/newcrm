import Link from "@/platform/link";
import { ProjectForm, type ProjectSource } from "@/components/delivery/forms";
import { DeliveryPanel } from "@/components/delivery/list";
import { crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { deliveryRecord } from "@/lib/delivery-api";
import { agreementHref, type Agreement } from "@/lib/agreements";
import { can, type StaffMember } from "@/lib/crm";
import type { ProjectStatusOption } from "@/lib/project-list";
import { leftOut, type SalesDocument } from "@/lib/sales";

export const generateMetadata = translatedTitle("New project");
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ agreement?: string; document?: string; customer?: string }> }) {
  const t = await getT();
  const user = await requirePermission("projects.manage");
  const params = await searchParams;
  const load = <Row,>(path: string, id?: string) => /^\d{1,15}$/.test(id ?? "") && can(user, "sales.manage") ? crmApi<{ data: Row }>(`${path}/${id}`).then((result) => result.data).catch(() => null) : null;
  early("/staff", "/project-account-options", "/project-statuses");
  // "Convert to project" on a contract, proposal, estimate or invoice fills in what it already says.
  const [agreement, document] = await Promise.all([load<Agreement>("/agreements", params.agreement), load<SalesDocument>("/sales/documents", params.document)]);
  const work = document?.items?.filter((item) => !leftOut(item)) ?? [];
  const from: ProjectSource | undefined = agreement?.customer ? { field: "agreement_id", id: agreement.id, customer: agreement.customer.id, title: agreement.title, description: agreement.description, starts_on: agreement.starts_on, value_cents: agreement.value_cents }
    : document?.customer ? { field: "sales_document_id", id: document.id, customer: document.customer.id, title: document.title, value_cents: document.total_cents, description: work.map((item) => item.description).join("\n"),
      scope: work.map((item, index) => `Step ${index + 1}: ${item.description}${item.details ? `\n${item.details}` : ""}`).join("\n") } : undefined;
  const back = agreement ? { title: agreement.title, href: agreementHref(agreement) } : document ? { title: document.number, href: `/admin/sales/${document.id}` } : null;
  const [staff, accounts, statuses] = await Promise.all([
    deliveryRecord<StaffMember[]>("/staff"),
    deliveryRecord<StaffMember[]>("/project-account-options"),
    deliveryRecord<ProjectStatusOption[]>("/project-statuses"),
  ]);
  return <>{back ? <Link href={back.href} className="back-link">{t("Back to {title}", { title: back.title })}</Link> : <Link href="/admin/projects" className="back-link">{t("Back to projects")}</Link>}
    <div className="page-heading"><div><h1>{t("New project")}</h1><p>{t("Choose a customer account and project team.")}</p></div></div>
    <DeliveryPanel>{accounts.length ? <ProjectForm accounts={accounts} staff={staff} statuses={statuses} from={from} customer={accounts.find(({ id }) => id === Number(params.customer))?.id} /> : <p>{t("Create a customer account before starting a project.")}</p>}</DeliveryPanel>
  </>;
}
