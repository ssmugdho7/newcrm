"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deletePurchasingItem, savePurchasingItem, type PurchasingState } from "@/lib/purchasing-actions";
import type { PurchasingItem } from "@/lib/purchasing";
import { usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type VendorChoice = { id: number; name: string };

function Fields({ item, vendors, categories }: { item?: PurchasingItem; vendors: VendorChoice[]; categories: string[] }) {
  const t = useT();
  const listId = item ? `item-categories-${item.id}` : "item-categories-new";
  const choices = item?.vendor && !vendors.some((vendor) => vendor.id === item.vendor!.id) ? [item.vendor, ...vendors] : vendors;
  return <>
    <div className="form-grid">
      <label className="field">{t("Name")}<input name="name" required maxLength={180} defaultValue={item?.name} placeholder={t("Architectural shingles")} /></label>
      <label className="field">{t("Code (optional)")}<input name="code" maxLength={60} defaultValue={item?.code ?? ""} /></label>
    </div>
    <div className="form-grid">
      <label className="field">{t("Usual cost")}<span className="money-input"><span aria-hidden="true">$</span><input name="cost" inputMode="decimal" required maxLength={12} defaultValue={item ? (item.cost_cents / 100).toFixed(2) : ""} placeholder="0.00" /></span></label>
      <label className="field">{t("Unit (optional)")}<input name="unit" maxLength={30} defaultValue={item?.unit ?? ""} placeholder={t("bundle, sq, ea")} /></label>
      <label className="field">{t("Category (optional)")}<input name="category" maxLength={80} list={listId} defaultValue={item?.category ?? ""} />
        <datalist id={listId}>{categories.map((category) => <option key={category} value={category} />)}</datalist></label>
    </div>
    <label className="field">{t("Usual vendor (optional)")}<select name="vendor_id" defaultValue={item?.vendor?.id ?? ""}><option value="">{t("None")}</option>
      {choices.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></label>
    <label className="field">{t("Description (optional)")}<textarea name="description" rows={2} maxLength={2000} defaultValue={item?.description ?? ""} /></label>
  </>;
}

function Notice({ state }: { state: PurchasingState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

export function NewPurchasingItem({ vendors, categories }: { vendors: VendorChoice[]; categories: string[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePurchasingItem.bind(null, null), {});
  return <details className="tax-rate"><summary><strong>{t("Add an item")}</strong></summary>
    <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <Fields vendors={vendors} categories={categories} />
      <Notice state={state} />
      <div><Button variant="primary" disabled={pending}>{pending ? t("Adding…") : t("Add item")}</Button></div>
    </form></details>;
}

export function PurchasingItemRow({ item, vendors, categories, editable }: { item: PurchasingItem; vendors: VendorChoice[]; categories: string[]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePurchasingItem.bind(null, item.id), {});
  const summary = <summary><strong>{item.name}</strong>{item.code && <span className="muted">{item.code}</span>}
    <span>{usd(item.cost_cents)}{item.unit ? ` ${t("per {unit}", { unit: item.unit })}` : ""}</span>{item.category && <span className="pill">{item.category}</span>}
    {!item.active && <span className="pill pill-closed">{t("Retired")}</span>}</summary>;
  if (!editable) return <li><details className="tax-rate">{summary}
    {item.vendor && <p>{t("Usual vendor: {name}", { name: item.vendor.name })}</p>}{item.description && <p className="preserve-lines">{item.description}</p>}</details></li>;
  return <li><details className="tax-rate">{summary}
    <form action={action} className="form-stack">
      <Fields item={item} vendors={vendors} categories={categories} />
      <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={item.active} /> {t("Offered on new orders")}</label>
      <Notice state={state} />
      <div className="form-actions"><Button disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button>
        <DeleteDialog quiet label={t("Delete")} title={t("Delete {name}?", { name: item.name })} description={t("Orders that already use it keep their lines. Untick “Offered on new orders” instead to keep it for reference.")}
          action={deletePurchasingItem.bind(null, item.id)} /></div>
    </form></details></li>;
}
