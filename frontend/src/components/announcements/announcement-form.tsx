"use client";

import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { RichTextEditor } from "@/components/knowledge-base/rich-text-editor";
import { deleteAnnouncement, saveAnnouncement } from "@/lib/announcement-actions";
import type { Announcement } from "@/lib/announcements";

export function AnnouncementForm({ announcement }: { announcement?: Announcement }) {
  const [state, action, pending] = useActionState(saveAnnouncement.bind(null, announcement?.id ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <label className="field">Title<input name="name" required maxLength={191} defaultValue={announcement?.name} placeholder="Office closed on Monday"
      aria-invalid={Boolean(error("name")) || undefined} />
      {error("name") && <small className="field-error">{error("name")}</small>}</label>
    <RichTextEditor name="message" label="Message" defaultValue={announcement?.message ?? ""} invalid={Boolean(error("message"))} describedBy={error("message") ? "announcement-message-error" : undefined} />
    {error("message") && <small className="field-error" id="announcement-message-error">{error("message")}</small>}
    <fieldset className="checkbox-group" aria-describedby={error("show_to_staff") ? "announcement-audience-error" : undefined}>
      <legend>Who sees it</legend>
      <label className="checkbox-row"><input type="checkbox" name="show_to_staff" defaultChecked={announcement?.show_to_staff ?? true} /> Staff, on their overview</label>
      <label className="checkbox-row"><input type="checkbox" name="show_to_customers" defaultChecked={announcement?.show_to_customers ?? false} /> Customers, on their portal home</label>
      <label className="checkbox-row"><input type="checkbox" name="show_author" defaultChecked={announcement?.show_author ?? false} /> Show {announcement?.author_name ? `“${announcement.author_name}”` : "my name"} as the author</label>
      {error("show_to_staff") && <small className="field-error" id="announcement-audience-error">{error("show_to_staff")}</small>}
    </fieldset>
    {announcement && <p className="field-hint">People who already dismissed it won&apos;t see it again after you save.</p>}
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions">
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : announcement ? "Save announcement" : "Publish announcement"}</Button>
    </div>
  </form>
  {/* Outside the edit form: the dialog has its own form, and forms can't be nested. */}
  {announcement && <div className="form-actions form-actions-secondary">
    <DeleteDialog quiet label="Delete announcement" title={`Delete “${announcement.name}”?`}
      description="It disappears for everyone at once. This can't be undone." action={deleteAnnouncement.bind(null, announcement.id)} />
  </div>}
  </Panel>;
}
