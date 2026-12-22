import { Camera } from "lucide-react";
import { Panel } from "@/components/ui";
import { photoSrc, photoThumbSrc, type FieldPhoto, type FieldRecords } from "@/lib/field";
import { PhotoTools, PhotoUploadForm, SignoffForm } from "./field-forms";
import { intlLocale, type Locale } from "@/lib/i18n";
import { useT } from "#use-t";

const when = (value: string | null, locale: Locale = "en") => value ? new Intl.DateTimeFormat(intlLocale(locale), { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }).format(new Date(value)) : "";

/** A job can have hundreds of photos; the rest wait behind a button so the page stays quick. */
const firstPhotos = 12;

/** Site photos and signed sign-offs for one project, for staff (all photos) or the customer (shared ones). */
export function FieldPanel({ area, project, records, viewer }: { area: "staff" | "portal"; project: number; records: FieldRecords; viewer: { id: number; name: string; canManage?: boolean }; }) {
  const t = useT();
  const staff = area === "staff";
  const grid = (photos: FieldPhoto[], label: string) => <ul className="photo-grid" aria-label={label}>{photos.map((photo) => <li key={photo.id}>
      <a href={photoSrc(area, project, photo.id)} target="_blank" rel="noopener noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element -- private photo streamed through the session, not optimisable */}
        <img src={photoThumbSrc(area, project, photo.id)} alt={photo.caption ?? t("Site photo from {date}", { date: when(photo.taken_at, t.locale) })} loading="lazy" />
      </a>
      <p className="photo-caption">{photo.caption ?? <span className="muted">{t("No caption")}</span>}<small>{[photo.task?.name, when(photo.taken_at, t.locale), staff ? photo.uploaded_by : null].filter(Boolean).join(" · ")}</small>
        {staff && <small>{photo.customer_visible ? t("Shared with the customer") : t("Staff only")}</small>}</p>
      {staff && <PhotoTools project={project} photo={photo.id} caption={photo.caption} shared={Boolean(photo.customer_visible)} canDelete={Boolean(viewer.canManage) || photo.uploaded_by_id === viewer.id} />}
    </li>)}</ul>;
  return <Panel className="field-panel">
    <div className="panel-heading"><h2>{staff ? t("Site photos and sign-offs") : t("Photos and sign-off")}</h2></div>
    {records.photos.length ? <>
      {grid(records.photos.slice(0, firstPhotos), t("Site photos"))}
      {records.photos.length > firstPhotos && <details className="field-details photo-more"><summary>{t(records.photos.length - firstPhotos === 1 ? "Show {count} older photo" : "Show {count} older photos", { count: records.photos.length - firstPhotos })}</summary>
        {grid(records.photos.slice(firstPhotos), t("Older site photos"))}</details>}
    </> : <div className="empty-state"><Camera size={26} aria-hidden="true" /><p>{staff ? t("No photos yet. Add before, during and after shots from the site.") : t("Photos from your project will appear here.")}</p></div>}
    {staff && <details className="field-details"><summary>{t("Add a photo")}</summary><PhotoUploadForm project={project} tasks={records.tasks} /></details>}
    <h3>{t("Sign-offs")}</h3>
    {records.signoffs.length ? <ul className="signoff-list">{records.signoffs.map((signoff) => <li key={signoff.id}>
      {/* eslint-disable-next-line @next/next/no-img-element -- inline data URL of the drawn signature */}
      <img src={signoff.signature} alt={t("Signature of {name}", { name: signoff.signed_name })} className="signature-image" />
      <div><strong>{signoff.signed_name}</strong> <small>({t(signoff.signer_role === "customer" ? "customer" : "staff")})</small>
        <div><small>{signoff.task ? t("Task: {name}", { name: signoff.task.name }) : t("Whole project")} · {when(signoff.signed_at, t.locale)}{staff && signoff.signer_ip ? ` · ${t("IP {signer_ip}", { signer_ip: signoff.signer_ip })}` : ""}</small></div>
        {signoff.notes && <p className="preserve-lines">{signoff.notes}</p>}</div>
    </li>)}</ul> : <p className="muted">{t("Nobody has signed off yet.")}</p>}
    <SignoffForm area={area} project={project} tasks={records.tasks} defaultName={viewer.name} />
  </Panel>;
}
