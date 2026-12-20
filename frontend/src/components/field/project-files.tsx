"use client";
import { useActionState } from "react";
import { Download, ExternalLink, Paperclip } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { uploadProjectFile } from "@/lib/field-actions";
import { useUploadTypes } from "@/components/upload-types-context";
import type { ProjectFile } from "@/lib/field";

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The customer account's files on the project page, with this project's attachments first. */
export function ProjectFiles({ project, files, portalVisible }: { project: number; files: ProjectFile[]; portalVisible: boolean }) {
  const [state, action, pending] = useActionState(uploadProjectFile.bind(null, project), {});
  const { accept, hint } = useUploadTypes();
  return <Panel className="vendor-files">
    <h2><Paperclip size={17} aria-hidden="true" /> Files</h2>
    {files.length ? <ul className="vendor-file-list">{files.map((file) => <li key={file.id}>
      {file.link_url ? <a href={file.link_url} target="_blank" rel="noopener noreferrer" className="vendor-file-name"><ExternalLink size={15} aria-hidden="true" />{file.name}</a>
        : <a href={`/project-file/${project}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>}
      <small className="muted">{file.link_url ? "Link" : size(file.size)} · {file.this_project ? "This project" : "Customer account"}{file.customer_upload ? " · From the customer" : file.customer_visible ? " · Shared" : file.shared_contacts ? ` · Shared with ${file.shared_contacts} ${file.shared_contacts === 1 ? "contact" : "contacts"}` : ""}</small>
    </li>)}</ul> : <p className="muted">No files for this customer yet.</p>}
    <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <label className="field">Attach a file<input type="file" name="file" required accept={accept} aria-describedby="project-file-types" /></label>
      <small id="project-file-types" className="field-hint">{hint}</small>
      {portalVisible && <label className="checkbox-row"><input type="checkbox" name="customer_visible" /> Share with the customer</label>}
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      <div><Button disabled={pending}>{pending ? "Uploading…" : "Attach"}</Button></div>
    </form>
  </Panel>;
}
