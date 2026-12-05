import { Camera } from "lucide-react";
import { Panel } from "@/components/ui";
import { photoSrc, type FieldRecords } from "@/lib/field";
import { PhotoTools, PhotoUploadForm, SignoffForm } from "./field-forms";

const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }).format(new Date(value)) : "";

/** Site photos and signed sign-offs for one project, for staff (all photos) or the customer (shared ones). */
export function FieldPanel({ area, project, records, viewer }: { area: "staff" | "portal"; project: number; records: FieldRecords; viewer: { id: number; name: string; canManage?: boolean } }) {
  const staff = area === "staff";
  return <Panel className="field-panel">
    <div className="panel-heading"><h2>{staff ? "Site photos and sign-offs" : "Photos and sign-off"}</h2></div>
    {records.photos.length ? <ul className="photo-grid" aria-label="Site photos">{records.photos.map((photo) => <li key={photo.id}>
      <a href={photoSrc(area, project, photo.id)} target="_blank" rel="noopener noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element -- private photo streamed through the session, not optimisable */}
        <img src={photoSrc(area, project, photo.id)} alt={photo.caption ?? `Site photo from ${when(photo.taken_at)}`} loading="lazy" />
      </a>
      <p className="photo-caption">{photo.caption ?? <span className="muted">No caption</span>}<small>{[photo.task?.name, when(photo.taken_at), staff ? photo.uploaded_by : null].filter(Boolean).join(" · ")}</small>
        {staff && <small>{photo.customer_visible ? "Shared with the customer" : "Staff only"}</small>}</p>
      {staff && <PhotoTools project={project} photo={photo.id} caption={photo.caption} shared={Boolean(photo.customer_visible)} canDelete={Boolean(viewer.canManage) || photo.uploaded_by_id === viewer.id} />}
    </li>)}</ul> : <div className="empty-state"><Camera size={26} aria-hidden="true" /><p>{staff ? "No photos yet. Add before, during and after shots from the site." : "Photos from your project will appear here."}</p></div>}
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
