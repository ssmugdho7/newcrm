"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { ManagedField } from "@/components/lists/managed-field";
import { listChoices } from "@/lib/managed-lists";
import { deletePriceGroup, deletePriceItem, savePriceGroup, savePriceItem } from "@/lib/price-list-actions";
import type { PriceGroup, PriceItem, PriceListState } from "@/lib/price-list";
import { usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

function Notice({ state }: { state: PriceListState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

function ItemFields({ item, groups, idPrefix, state }: { item?: PriceItem; groups: PriceGroup[]; idPrefix: string; state: PriceListState }) {
  const t = useT();
  const error = (name: string) => state.fields?.[name]?.[0];
  return <>
    <label className="field">{t("Name")}<input name="description" required maxLength={200} defaultValue={item?.description} placeholder={t("Drywall patching and painting")}
      aria-invalid={Boolean(error("description")) || undefined} /></label>
    <label className="field">{t("Details (optional)")}<textarea name="long_description" maxLength={2000} rows={2} defaultValue={item?.long_description ?? ""} placeholder={t("What the price covers")} /></label>
    <div className="form-grid">
      <label className="field">{t("Price")}<span className="money-input"><span aria-hidden="true">$</span><input name="rate" inputMode="decimal" required maxLength={12} placeholder="0.00"
        defaultValue={item ? (item.rate_cents / 100).toFixed(2) : ""} aria-invalid={Boolean(error("rate") || error("rate_cents")) || undefined} /></span></label>
      <label className="field">{t("Unit (optional)")}<input name="unit" maxLength={40} defaultValue={item?.unit ?? ""} placeholder={t("Hour, Each, Sqft")} /></label>
      <ManagedField list="price-groups" label={t("Group")} name="sales_item_group_id" first={<option value="">{t("No group")}</option>} options={listChoices(groups)} start={String(item?.group?.id ?? "")} />
    </div>
    {item && <label className="checkbox-row" htmlFor={`${idPrefix}-active`}><input id={`${idPrefix}-active`} type="checkbox" name="active" defaultChecked={item.active} /> {t("Offered when adding lines (turn off to retire it without deleting)")}</label>}
  </>;
}

function ItemRow({ item, groups, editable }: { item: PriceItem; groups: PriceGroup[]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePriceItem.bind(null, item.id), {});
  const summary = <summary>
    <strong>{item.description}</strong>
    <span>{usd(item.rate_cents)}{item.unit && <> / {item.unit}</>}{item.group && <> · {item.group.name}</>}{!item.active && <> · <span className="pill">{t("Retired")}</span></>}</span>
  </summary>;
  if (!editable) return <li><details>{summary}{item.long_description ? <p className="saved-reply-preview">{item.long_description}</p> : <p className="muted saved-reply-preview">{t("No details.")}</p>}</details></li>;
  return <li><details>{summary}
    <form action={action} className="form-stack">
      <ItemFields item={item} groups={groups} idPrefix={`price-item-${item.id}`} state={state} />
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? t("Saving…") : t("Save item")}</Button>
        <DeleteDialog quiet label={t("Delete")} title={t("Delete “{description}”?", { description: item.description })} description={t("It leaves the price list. Estimates and invoices that already use it keep their lines. To keep it for reference, turn off “Offered when adding lines” instead.")}
          action={deletePriceItem.bind(null, item.id)} /></div>
    </form>
  </details></li>;
}

function AddItem({ groups }: { groups: PriceGroup[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePriceItem.bind(null, null), {});
  return <details className="saved-reply-add" open={state.message !== undefined && !state.saved ? true : undefined}>
    <summary className="button secondary"><Plus size={16} aria-hidden="true" /> {t("Add an item")}</summary>
    <Panel><form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <ItemFields groups={groups} idPrefix="price-item-new" state={state} />
      <Notice state={state} />
      <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Add item")}</Button></div>
    </form></Panel>
  </details>;
}

export function PriceItems({ items, groups, editable }: { items: PriceItem[]; groups: PriceGroup[]; editable: boolean }) {
  const t = useT();
  return <>
    {editable && <AddItem groups={groups} />}
    <Panel>{items.length ? <ul className="saved-reply-list">{items.map((item) => <ItemRow key={item.id} item={item} groups={groups} editable={editable} />)}</ul>
      : <p className="muted">{t("No items match.")}</p>}</Panel>
  </>;
}

function GroupRow({ group }: { group: PriceGroup }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePriceGroup.bind(null, group.id), {});
  return <li><details><summary><strong>{group.name}</strong><span>{group.items_count === 1 ? t("1 item") : t("{items_count} items", { items_count: group.items_count })}</span></summary>
    <form action={action} className="form-stack">
      <label className="field">{t("Name")}<input name="name" required maxLength={120} defaultValue={group.name} /></label>
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? t("Saving…") : t("Rename")}</Button>
        <DeleteDialog quiet label={t("Delete group")} title={t("Delete {name}?", { name: group.name })} description={t("Its items stay in the price list with no group. This can't be undone.")}
          action={deletePriceGroup.bind(null, group.id)} /></div>
    </form>
  </details></li>;
}

export function PriceGroups({ groups }: { groups: PriceGroup[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePriceGroup.bind(null, null), {});
  return <Panel>
    <div className="panel-heading"><div><h2>{t("Groups")}</h2><p>{t("Sort the price list by trade, such as Plumbing or Roofing.")}</p></div></div>
    {groups.length > 0 && <ul className="saved-reply-list">{groups.map((group) => <GroupRow key={group.id} group={group} />)}</ul>}
    <form action={action} className="form-stack price-group-add" key={state.saved ? state.message : undefined}>
      <div className="inline-add"><label className="field">{t("New group")}<input name="name" required maxLength={120} placeholder={t("Roofing")} /></label>
        <Button disabled={pending}>{pending ? t("Adding…") : t("Add group")}</Button></div>
      <Notice state={state} />
    </form>
  </Panel>;
}
