"use client";
import { useActionState } from "react";
import { Download, ExternalLink, Paperclip } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { uploadProjectFile } from "@/lib/field-actions";
import { useUploadTypes } from "@/components/upload-types-context";
import type { ProjectFile } from "@/lib/field";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The customer account's files on the project page, with this project's attachments first. */
export function ProjectFiles({ project, files, portalVisible }: { project: number; files: ProjectFile[]; portalVisible: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(uploadProjectFile.bind(null, project), {});
  const { accept, hint } = useUploadTypes();
  return <Panel className="vendor-files">
    <h2><Paperclip size={17} aria-hidden="true" /> {t("Files")}</h2>
    {files.length ? <ul className="vendor-file-list">{files.map((file) => <li key={file.id}>
      {file.link_url ? <a href={file.link_url} target="_blank" rel="noopener noreferrer" className="vendor-file-name"><ExternalLink size={15} aria-hidden="true" />{file.name}</a>
        : <a href={`/project-file/${project}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>}
      <small className="muted">{file.link_url ? t("Link") : size(file.size)} · {file.this_project ? t("This project") : t("Customer account")}{file.customer_upload ? ` · ${t("From the customer")}` : file.customer_visible ? ` · ${t("Shared")}` : file.shared_contacts ? ` · ${file.shared_contacts === 1 ? t("Shared with {shared_contacts} contact", { shared_contacts: file.shared_contacts }) : t("Shared with {shared_contacts} contacts", { shared_contacts: file.shared_contacts })}` : ""}</small>
    </li>)}</ul> : <p className="muted">{t("No files for this customer yet.")}</p>}
    <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <FileField label={t("Attach a file")} name="file" required accept={accept} aria-describedby="project-file-types" />
      <small id="project-file-types" className="field-hint">{hint}</small>
      {portalVisible && <label className="checkbox-row"><input type="checkbox" name="customer_visible" /> {t("Share with the customer")}</label>}
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      <div><Button disabled={pending}>{pending ? t("Uploading…") : t("Attach")}</Button></div>
    </form>
  </Panel>;
}
