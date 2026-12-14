import { NotesPanel } from "@/components/follow-up/notes-panel";
import { crmApi, requireUser } from "@/lib/api";
import type { RecordNote } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

export const metadata = { title: "My notes" };

export default async function MyNotesPage() {
  const user = await requireUser("staff");
  const now = requestTime();
  const { data: notes } = await crmApi<{ data: RecordNote[] }>(`/record-notes?subject_type=personal&subject_id=${user.id}`);
  return <div className="delivery-stack">
    <div className="page-heading">
      <div><p className="eyebrow">Just for you</p><h1>My notes</h1>
        <p>Keep ideas, snippets and reminders to yourself here. Nobody else sees these notes, administrators included.</p></div>
    </div>
    <NotesPanel subject={{ type: "personal", id: user.id }} notes={notes} now={now} heading="Notes" />
  </div>;
}
