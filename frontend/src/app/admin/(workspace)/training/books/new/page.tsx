import Link from "@/platform/link";
import { BookForm } from "@/components/training/book-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";

export const generateMetadata = translatedTitle("New training book");

export default async function NewTrainingBook() {
  const t = await getT();
  await requirePermission("training.manage");
  const staff = (await crmApi<{ data: StaffMember[] }>("/staff")).data;
  return <>
    <Link href="/admin/training" className="back-link">{t("Back to training")}</Link>
    <div className="page-heading"><div><h1>{t("New book")}</h1><p>{t("A book groups related articles and decides who can read them.")}</p></div></div>
    <BookForm staff={staff} />
  </>;
}
