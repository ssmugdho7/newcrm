import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { NoteForm } from "@/components/notes/note-form";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { readNoteSetup } from "@/lib/notes-server";

export const generateMetadata = translatedTitle("New note");

export default async function NewNote({ searchParams }: { searchParams: Promise<{ source?: string; record?: string }> }) {
  const t = await getT();
  const [viewer, { source, record }, setup] = await Promise.all([requireUser("staff"), searchParams, readNoteSetup()]);
  const from = setup.sources.find(({ key, active }) => key === source && active);
  const about = from?.records && /^\d{1,15}$/.test(record ?? "") ? await crmApi<{ data: { id: number; name: string }[] }>(`/notes/records/${from.key}?id=${record}`).then(({ data }) => data[0]).catch(() => undefined) : undefined;
  return <><Link href="/admin/notes" className="back-link"><ArrowLeft size={16} /> {t("Back to notes")}</Link>
    <div className="page-heading"><div><h1>{t("New note")}</h1></div></div>
    <NoteForm setup={setup} viewerId={viewer.id} source={from?.key} about={about && { type: "customer", ...about }} /></>;
}
