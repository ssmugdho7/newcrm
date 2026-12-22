"use client";

import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { RichTextEditor } from "@/components/knowledge-base/rich-text-editor";
import { deleteAnnouncement, saveAnnouncement } from "@/lib/announcement-actions";
import type { Announcement } from "@/lib/announcements";
import { useT } from "@/components/i18n-provider";

export function AnnouncementForm({ announcement }: { announcement?: Announcement }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAnnouncement.bind(null, announcement?.id ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <label className="field">{t("Title")}<input name="name" required maxLength={191} defaultValue={announcement?.name} placeholder={t("Office closed on Monday")}
      aria-invalid={Boolean(error("name")) || undefined} />
      {error("name") && <small className="field-error">{t(error("name"))}</small>}</label>
    <RichTextEditor name="message" label={t("Message")} defaultValue={announcement?.message ?? ""} invalid={Boolean(error("message"))} describedBy={error("message") ? "announcement-message-error" : undefined} />
    {error("message") && <small className="field-error" id="announcement-message-error">{t(error("message"))}</small>}
    <fieldset className="checkbox-group" aria-describedby={error("show_to_staff") ? "announcement-audience-error" : undefined}>
      <legend>{t("Who sees it")}</legend>
      <label className="checkbox-row"><input type="checkbox" name="show_to_staff" defaultChecked={announcement?.show_to_staff ?? true} /> {t("Staff, on their overview")}</label>
      <label className="checkbox-row"><input type="checkbox" name="show_to_customers" defaultChecked={announcement?.show_to_customers ?? false} /> {t("Customers, on their portal home")}</label>
      <label className="checkbox-row"><input type="checkbox" name="show_author" defaultChecked={announcement?.show_author ?? false} /> {announcement?.author_name ? t("Show “{author_name}” as the author", { author_name: announcement.author_name }) : t("Show my name as the author")}</label>
      {error("show_to_staff") && <small className="field-error" id="announcement-audience-error">{t(error("show_to_staff"))}</small>}
    </fieldset>
    {announcement && <p className="field-hint">{t("People who already dismissed it won't see it again after you save.")}</p>}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : announcement ? t("Save announcement") : t("Publish announcement")}</Button>
    </div>
  </form>
  {/* Outside the edit form: the dialog has its own form, and forms can't be nested. */}
  {announcement && <div className="form-actions form-actions-secondary">
    <DeleteDialog quiet label={t("Delete announcement")} title={t("Delete “{name}”?", { name: announcement.name })}
      description={t("It disappears for everyone at once. This can't be undone.")} action={deleteAnnouncement.bind(null, announcement.id)} />
  </div>}
  </Panel>;
}
