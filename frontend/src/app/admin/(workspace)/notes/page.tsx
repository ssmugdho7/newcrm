import { NotesPanel } from "@/components/follow-up/notes-panel";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { RecordNote } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

export const generateMetadata = translatedTitle("My notes");

export default async function MyNotesPage() {
  const t = await getT();
  const user = await requireUser("staff");
  const now = requestTime();
  const { data: notes } = await crmApi<{ data: RecordNote[] }>(`/record-notes?subject_type=personal&subject_id=${user.id}`);
  return <div className="delivery-stack">
    <div className="page-heading">
      <div><p className="eyebrow">{t("Just for you")}</p><h1>{t("My notes")}</h1>
        <p>{t("Keep ideas, snippets and reminders to yourself here. Nobody else sees these notes, administrators included.")}</p></div>
    </div>
    <NotesPanel subject={{ type: "personal", id: user.id }} notes={notes} now={now} heading={t("Notes")} />
  </div>;
}
