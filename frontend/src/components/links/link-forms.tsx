"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, buttonClass } from "@/components/ui";
import { deleteStaffLink, saveStaffLink } from "@/lib/staff-link-actions";
import type { StaffLink, StaffLinkState } from "@/lib/staff-links";
import styles from "./links.module.css";
import { useT } from "@/components/i18n-provider";

function Fields({ link, state, groups }: { link?: StaffLink; state: StaffLinkState; groups: string[] }) {
  const t = useT();
  const start = (name: string, value?: string | null) => state.values?.[name] ?? value ?? "";
  return <>
    <div className="form-grid">
      <label className="field">{t("Name")}<input name="title" required maxLength={150} defaultValue={start("title", link?.title)} placeholder={t("Tampa Glass")} autoComplete="off" /></label>
      <label className="field">{t("Web address")}<input name="url" inputMode="url" maxLength={2000} defaultValue={start("url", link?.url)} placeholder="tampaglass.com" autoComplete="off" autoCapitalize="off" /></label>
      <label className="field">{t("Phone")}<input name="phone" type="tel" maxLength={50} defaultValue={start("phone", link?.phone)} autoComplete="off" /></label>
      <label className="field">{t("Email")}<input name="email" type="email" maxLength={254} defaultValue={start("email", link?.email)} autoComplete="off" /></label>
      <label className="field">{t("Group")}<input name="group" maxLength={100} list="link-groups" defaultValue={start("group", link?.group)} placeholder={t("Pasco County, Meetings…")} autoComplete="off" /></label>
      <label className="field">{t("Tags, separated by commas")}<input name="tags" maxLength={800} defaultValue={start("tags", link?.tags.join(", "))} placeholder={t("glass, windows")} autoComplete="off" /></label>
      <label className="field field-wide">{t("Notes")}<textarea name="notes" rows={3} maxLength={5000} defaultValue={start("notes", link?.notes)} /></label>
    </div>
    <datalist id="link-groups">{groups.map((group) => <option key={group} value={group} />)}</datalist>
  </>;
}

const Private = ({ checked }: { checked: boolean }) => {
  const t = useT();
  return <label className="checkbox-row"><input type="checkbox" name="is_private" value="yes" defaultChecked={checked} /> {t("Only I can see it")}</label>;
};

export function NewLink({ groups }: { groups: string[] }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveStaffLink.bind(null, null), {});
  return <details className="saved-reply-add">
    <summary className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Add a link")}</summary>
    <form action={action} className="panel form-stack" key={state.stamp ?? "new"}>
      <p className="muted">{t("Give it a name and at least one way to use it: a web address, phone, email or note.")}</p>
      <Fields state={state} groups={groups} />
      <Private checked={state.values?.is_private === "yes"} />
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      <div><Button variant="primary" disabled={busy}>{busy ? t("Adding…") : t("Add link")}</Button></div>
    </form>
  </details>;
}

export function LinkTools({ link, groups }: { link: StaffLink; groups: string[] }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [state, action, busy] = useActionState(async (previous: StaffLinkState, form: FormData) => {
    const result = await saveStaffLink(link.id, previous, form);
    if (result.saved) setEditing(false);
    return result.saved ? {} : result;
  }, {} as StaffLinkState);
  if (!editing) return <div className={styles.tools}>
    <Button type="button" size="compact" variant="ghost" onClick={() => setEditing(true)} aria-label={t("Edit {title}", { title: link.title })}><Pencil size={14} aria-hidden="true" />{t("Edit")}</Button>
    <DeleteDialog quiet label={t("Delete")} title={t("Delete {title}?", { title: link.title })} description={link.is_private ? t("It is removed for good.") : t("It is removed for everyone on the team, for good.")} action={deleteStaffLink.bind(null, link.id)} />
  </div>;
  return <form action={action} className={`form-stack ${styles.edit}`} key={state.stamp ?? "edit"} aria-label={t("Edit {title}", { title: link.title })}>
    <Fields link={link} state={state} groups={groups} />
    {link.is_mine && <Private checked={state.values ? state.values.is_private === "yes" : link.is_private} />}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={busy}>{busy ? t("Saving…") : t("Save")}</Button><Button type="button" variant="ghost" onClick={() => setEditing(false)}>{t("Cancel")}</Button></div>
  </form>;
}
