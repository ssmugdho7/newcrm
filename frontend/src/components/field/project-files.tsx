"use client";
import { useActionState } from "react";
import { Download, Paperclip } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { uploadProjectFile } from "@/lib/field-actions";
import { fileAccept } from "@/lib/customer-files";
import type { ProjectFile } from "@/lib/field";

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The customer account's files on the project page, with this project's attachments first. */
export function ProjectFiles({ project, files, portalVisible }: { project: number; files: ProjectFile[]; portalVisible: boolean }) {
  const [state, action, pending] = useActionState(uploadProjectFile.bind(null, project), {});
  return <Panel className="vendor-files">
    <h2><Paperclip size={17} aria-hidden="true" /> Files</h2>
    {files.length ? <ul className="vendor-file-list">{files.map((file) => <li key={file.id}>
      <a href={`/project-file/${project}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>
      <small className="muted">{size(file.size)} · {file.this_project ? "This project" : "Customer account"}{file.customer_upload ? " · From the customer" : file.customer_visible ? " · Shared" : ""}</small>
    </li>)}</ul> : <p className="muted">No files for this customer yet.</p>}
    <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <label className="field">Attach a file<input type="file" name="file" required accept={fileAccept} aria-describedby="project-file-types" /></label>
      <small id="project-file-types" className="field-hint">PDF, photos, Word, Excel or text, up to 10 MB.</small>
      {portalVisible && <label className="checkbox-row"><input type="checkbox" name="customer_visible" /> Share with the customer</label>}
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      <div><Button disabled={pending}>{pending ? "Uploading…" : "Attach"}</Button></div>
    </form>
  </Panel>;
}
