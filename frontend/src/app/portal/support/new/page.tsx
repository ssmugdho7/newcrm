import Link from "next/link";
import { Panel } from "@/components/ui";
import { NewTicketForm } from "@/components/support/forms";
import { crmApi, getT, requirePortal, translatedTitle } from "@/lib/api";
import type { DepartmentOption } from "@/lib/support";

export const generateMetadata = translatedTitle("New support ticket");

export default async function NewTicket() {
  await requirePortal("support");
  const t = await getT();
  const departments = (await crmApi<{ data: DepartmentOption[] }>("/support/departments")).data;
  return <>
    <Link href="/portal/support" className="back-link">{t("Back to support tickets")}</Link>
    <div className="page-heading"><div><h1>{t("New support ticket")}</h1><p>{t("Tell us what you need help with.")}</p></div></div>
    <Panel className="lead-form"><NewTicketForm area="customer" departments={departments} /></Panel>
  </>;
}
