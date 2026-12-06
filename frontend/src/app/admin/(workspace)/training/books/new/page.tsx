import Link from "next/link";
import { BookForm } from "@/components/training/book-form";
import { crmApi, requirePermission } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";

export const metadata = { title: "New training book" };

export default async function NewTrainingBook() {
  await requirePermission("training.manage");
  const staff = (await crmApi<{ data: StaffMember[] }>("/staff")).data;
  return <>
    <Link href="/admin/training" className="back-link">Back to training</Link>
    <div className="page-heading"><div><h1>New book</h1><p>A book groups related articles and decides who can read them.</p></div></div>
    <BookForm staff={staff} />
  </>;
}
