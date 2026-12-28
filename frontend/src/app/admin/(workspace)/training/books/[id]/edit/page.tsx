import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { BookForm } from "@/components/training/book-form";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import { idPattern, type TrainingBookDetail } from "@/lib/training";

export const generateMetadata = translatedTitle("Edit training book");

export default async function EditTrainingBook({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("training.manage");
  const { id } = await params;
  if (!idPattern.test(id)) notFound();
  const [{ data: book }, { data: staff }] = await Promise.all([
    crmApi<TrainingBookDetail>(`/training/books/${id}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    }),
    crmApi<{ data: StaffMember[] }>("/staff"),
  ]);
  return <>
    <Link href={`/admin/training/books/${book.id}`} className="back-link">{t("Back to the book")}</Link>
    <div className="page-heading"><div><h1>{t("Edit book")}</h1></div></div>
    <BookForm book={book} staff={staff} />
  </>;
}
