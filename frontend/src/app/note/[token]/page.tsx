import { notFound } from "@/platform/navigation";
import { SolarPublicShell, pageLocale } from "@/components/solar/public-shell";
import { Panel } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import { businessZone } from "@/lib/follow-up";
import { noteLink } from "@/lib/notes";

export const metadata = { title: "Note", robots: { index: false, follow: false } };

/** A note somebody shared, from its private link. */
export default async function SharedNotePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { token } = await params;
  if (!noteLink.test(token)) notFound();
  const locale = pageLocale((await searchParams).lang);
  const note = await crmApi<{ data: { title: string; color: string; html: string; created_at: string } }>(`/public/notes/${token}`, { authenticated: false }).then(({ data }) => data).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  return <SolarPublicShell locale={locale} path={`/note/${token}`}>
    <Panel className="note-sheet" style={{ borderTopColor: note.color }}><h1>{note.title}</h1>
      <p className="muted"><time dateTime={note.created_at}>{new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { timeZone: businessZone, dateStyle: "long" }).format(new Date(note.created_at))}</time></p>
      <div className="kb-body note-text" dangerouslySetInnerHTML={{ __html: note.html }} /></Panel>
  </SolarPublicShell>;
}
