"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteGroup, saveGroup } from "@/lib/knowledge-base-actions";
import { groupColor, type KbActionState, type KbGroup } from "@/lib/knowledge-base";
import { useT } from "@/components/i18n-provider";

function Notice({ state }: { state: KbActionState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

function Fields({ group, idPrefix }: { group?: KbGroup; idPrefix: string }) {
  const t = useT();
  return <>
    <div className="form-grid">
      <label className="field">{t("Name")}<input name="name" required maxLength={150} defaultValue={group?.name} placeholder={t("Invoices and payments")} /></label>
      <label className="field">{t("Color")}<input name="color" type="color" defaultValue={groupColor(group?.color) ?? "#3598db"} /></label>
      <label className="field">{t("Order")}<input name="position" inputMode="numeric" pattern="\d{1,6}" maxLength={6} defaultValue={group?.position ?? ""} placeholder={t("Last")} /></label>
    </div>
    <label className="field">{t("Description (optional)")}<textarea name="description" rows={2} maxLength={2000} defaultValue={group?.description ?? ""} /></label>
    <label className="checkbox-row" htmlFor={`${idPrefix}-active`}><input id={`${idPrefix}-active`} type="checkbox" name="active" defaultChecked={group?.active ?? true} /> {t("Shown to customers and visitors")}</label>
  </>;
}

function GroupCard({ group, editable }: { group: KbGroup; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveGroup.bind(null, group.id), {});
  const summary = <summary>
    <span className="kb-swatch" style={{ background: groupColor(group.color) }} aria-hidden="true" />
    <strong>{group.name}</strong>
    <span className="muted">{group.articles_count} {group.articles_count === 1 ? t("article") : t("articles")}</span>
    {!group.active && <span className="pill">{t("Hidden")}</span>}
  </summary>;
  if (!editable) return <li><details className="tax-rate">{summary}<p>{group.description || t("No description.")}</p></details></li>;
  return <li><details className="tax-rate">{summary}
    <form action={action} className="form-stack">
      <Fields group={group} idPrefix={`kb-group-${group.id}`} />
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? t("Saving…") : t("Save group")}</Button></div>
    </form>
    {/* Outside the edit form: the dialog has its own form, and forms can't be nested. */}
    <div className="form-actions form-actions-secondary">
      {group.articles_count === 0
        ? <DeleteDialog quiet label={t("Delete group")} title={t("Delete {name}?", { name: group.name })} description={t("The group has no articles. This can't be undone.")} action={deleteGroup.bind(null, group.id)} />
        : <small className="field-hint">{t("Move or delete its articles to delete this group.")}</small>}
    </div>
  </details></li>;
}

export function GroupsPanel({ groups, editable }: { groups: KbGroup[]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveGroup.bind(null, null), {});
  return <div className="sales-settings-stack">
    <Panel className="sales-settings">
      <h2>{t("Groups")}</h2>
      {groups.length ? <ul className="tax-rate-list">{groups.map((group) => <GroupCard key={group.id} group={group} editable={editable} />)}</ul>
        : <p className="muted">{t("No groups yet.")}</p>}
    </Panel>
    {editable && <Panel className="sales-settings">
      <h2><Plus size={17} aria-hidden="true" /> {t("Add a group")}</h2>
      <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
        <Fields idPrefix="kb-group-new" />
        <Notice state={state} />
        <div><Button variant="primary" disabled={pending}>{pending ? t("Adding…") : t("Add group")}</Button></div>
      </form>
    </Panel>}
  </div>;
}
