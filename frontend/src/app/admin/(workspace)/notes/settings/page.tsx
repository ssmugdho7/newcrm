import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { DefaultColor, NoteLabels } from "@/components/notes/note-settings";
import { Panel } from "@/components/ui";
import { getT, requireAdmin, translatedTitle } from "@/lib/api";
import { readNoteSetup } from "@/lib/notes-server";

export const generateMetadata = translatedTitle("Note settings");

export default async function NoteSettings() {
  const t = await getT();
  await requireAdmin();
  const setup = await readNoteSetup();
  const ids = (list: { id: number }[]) => list.map(({ id }) => id).join();
  return <><Link className="back-link" href="/admin/notes"><ArrowLeft size={16} /> {t("Back to notes")}</Link>
    <div className="page-heading"><div><h1>{t("Note settings")}</h1><p>{t("The color a new note starts with, and the sources and types to choose from.")}</p></div></div>
    <div className="delivery-stack">
      <Panel className="profile-card" aria-labelledby="note-color-heading"><h2 id="note-color-heading">{t("Default color")}</h2><DefaultColor key={setup.default_color} color={setup.default_color} /></Panel>
      <Panel className="profile-card" aria-labelledby="note-sources-heading"><h2 id="note-sources-heading">{t("Sources")}</h2><NoteLabels key={ids(setup.sources)} kind="source" labels={setup.sources} /></Panel>
      <Panel className="profile-card" aria-labelledby="note-types-heading"><h2 id="note-types-heading">{t("Types")}</h2><NoteLabels key={ids(setup.types)} kind="type" labels={setup.types} /></Panel>
    </div></>;
}
