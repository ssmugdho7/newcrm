import { Camera } from "lucide-react";
import { Panel } from "@/components/ui";
import { photoSrc, photoThumbSrc, type FieldPhoto, type FieldRecords } from "@/lib/field";
import { PhotoTools, PhotoUploadForm, SignoffForm } from "./field-forms";

const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }).format(new Date(value)) : "";

/** A job can have hundreds of photos; the rest wait behind a button so the page stays quick. */
const firstPhotos = 12;

/** Site photos and signed sign-offs for one project, for staff (all photos) or the customer (shared ones). */
export function FieldPanel({ area, project, records, viewer }: { area: "staff" | "portal"; project: number; records: FieldRecords; viewer: { id: number; name: string; canManage?: boolean } }) {
  const staff = area === "staff";
  const grid = (photos: FieldPhoto[], label: string) => <ul className="photo-grid" aria-label={label}>{photos.map((photo) => <li key={photo.id}>
      <a href={photoSrc(area, project, photo.id)} target="_blank" rel="noopener noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element -- private photo streamed through the session, not optimisable */}
        <img src={photoThumbSrc(area, project, photo.id)} alt={photo.caption ?? `Site photo from ${when(photo.taken_at)}`} loading="lazy" />
      </a>
      <p className="photo-caption">{photo.caption ?? <span className="muted">No caption</span>}<small>{[photo.task?.name, when(photo.taken_at), staff ? photo.uploaded_by : null].filter(Boolean).join(" · ")}</small>
        {staff && <small>{photo.customer_visible ? "Shared with the customer" : "Staff only"}</small>}</p>
      {staff && <PhotoTools project={project} photo={photo.id} caption={photo.caption} shared={Boolean(photo.customer_visible)} canDelete={Boolean(viewer.canManage) || photo.uploaded_by_id === viewer.id} />}
    </li>)}</ul>;
  return <Panel className="field-panel">
    <div className="panel-heading"><h2>{staff ? "Site photos and sign-offs" : "Photos and sign-off"}</h2></div>
    {records.photos.length ? <>
      {grid(records.photos.slice(0, firstPhotos), "Site photos")}
      {records.photos.length > firstPhotos && <details className="field-details photo-more"><summary>Show {records.photos.length - firstPhotos} older {records.photos.length - firstPhotos === 1 ? "photo" : "photos"}</summary>
        {grid(records.photos.slice(firstPhotos), "Older site photos")}</details>}
    </> : <div className="empty-state"><Camera size={26} aria-hidden="true" /><p>{staff ? "No photos yet. Add before, during and after shots from the site." : "Photos from your project will appear here."}</p></div>}
    {staff && <details className="field-details"><summary>Add a photo</summary><PhotoUploadForm project={project} tasks={records.tasks} /></details>}
    <h3>Sign-offs</h3>
    {records.signoffs.length ? <ul className="signoff-list">{records.signoffs.map((signoff) => <li key={signoff.id}>
      {/* eslint-disable-next-line @next/next/no-img-element -- inline data URL of the drawn signature */}
      <img src={signoff.signature} alt={`Signature of ${signoff.signed_name}`} className="signature-image" />
      <div><strong>{signoff.signed_name}</strong> <small>({signoff.signer_role === "customer" ? "customer" : "staff"})</small>
        <div><small>{signoff.task ? `Task: ${signoff.task.name}` : "Whole project"} · {when(signoff.signed_at)}{staff && signoff.signer_ip ? ` · IP ${signoff.signer_ip}` : ""}</small></div>
        {signoff.notes && <p className="preserve-lines">{signoff.notes}</p>}</div>
    </li>)}</ul> : <p className="muted">Nobody has signed off yet.</p>}
    <SignoffForm area={area} project={project} tasks={records.tasks} defaultName={viewer.name} />
  </Panel>;
}
