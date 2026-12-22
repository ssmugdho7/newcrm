"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { FileField, SavedPicture } from "@/components/file-field";
import { Button, buttonClass } from "@/components/ui";
import { megabytes } from "@/lib/files";
import { deleteStoreProduct, saveStoreProduct } from "@/lib/store-actions";
import { imageUrl, optionLines, type StoreProduct, type StoreState } from "@/lib/store";
import styles from "./store.module.css";
import { useT } from "@/components/i18n-provider";

const dollars = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);

function Fields({ product, state, categories }: { product?: StoreProduct; state: StoreState; categories: string[] }) {
  const t = useT();
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <>
    <div className="form-grid">
      <label className="field">{t("Name")}<input name="name" required maxLength={180} defaultValue={product?.name} placeholder={t("Gutter cleaning")} />{error("name")}</label>
      <label className="field">{t("Category")}<input name="category" maxLength={120} list="store-categories" defaultValue={product?.category ?? ""} placeholder={t("Cleaning")} />{error("category")}</label>
      <label className="field">{t("Price ($)")}<input name="price" required inputMode="decimal" maxLength={12} defaultValue={dollars(product?.price_cents)} placeholder="450" />{error("price_cents") || error("price")}</label>
      <label className="field">{t("Per (optional)")}<input name="unit" maxLength={40} defaultValue={product?.unit ?? ""} placeholder={t("visit, room, hour")} />{error("unit")}</label>
      <label className="field">{t("Sale price ($, optional)")}<input name="sale_price" inputMode="decimal" maxLength={12} defaultValue={dollars(product?.sale_price_cents)} />{error("sale_price_cents") || error("sale_price")}</label>
      <label className="field">{t("Sale ends (optional)")}<input name="sale_ends_on" type="date" defaultValue={product?.sale_ends_on ?? ""} />{error("sale_ends_on")}</label>
      <label className="field field-wide">{t("Description")}<textarea name="description" rows={3} maxLength={3000} defaultValue={product?.description ?? ""} placeholder={t("What's included, and for what size of home")} />{error("description")}</label>
      <label className="field field-wide">{t("Choices that set the price (optional)")}<textarea name="options" rows={4} maxLength={12000} defaultValue={product ? optionLines(product.options) : ""} placeholder={t("Door size: 2 car garage = 2900 Door size: 3 car garage = 4300 Haul away old door = 550")} />
        <small className="field-hint">{t("One per line. The customer picks one, and its price replaces the regular price.")}</small>{error("options")}</label>
      <div className="file-saved">
        {product?.has_image && <SavedPicture src={imageUrl(product)} name="remove_image" value="yes" label={t("Picture")} />}
        <FileField name="image" label={product?.has_image ? t("New picture (optional)") : t("Picture (optional)")} accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" maxBytes={megabytes(5)} keep={!state.saved}
          hint={t("JPEG, PNG or WebP, up to 5 MB.")} error={error("image")} />
      </div>
    </div>
    <datalist id="store-categories">{categories.map((name) => <option key={name} value={name} />)}</datalist>
    <label className="checkbox-row"><input type="checkbox" name="active" value="yes" defaultChecked={product?.active ?? true} /> {t("For sale in the store")}</label>
  </>;
}

export function NewProduct({ categories }: { categories: string[] }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveStoreProduct.bind(null, null), {});
  return <details className="saved-reply-add" open={state.saved === false ? true : undefined}>
    <summary className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Add a product")}</summary>
    <form action={action} className="panel form-stack" key={state.saved ? state.stamp : "new"}>
      <Fields state={state} categories={categories} />
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      <div><Button variant="primary" disabled={busy}>{busy ? t("Adding…") : t("Add product")}</Button></div>
    </form>
  </details>;
}

export function ProductTools({ product, categories, editable }: { product: StoreProduct; categories: string[]; editable: boolean }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [state, action, busy] = useActionState(async (previous: StoreState, form: FormData) => {
    const result = await saveStoreProduct(product.id, previous, form);
    if (result.saved) setEditing(false);
    return result.saved ? {} : result;
  }, {} as StoreState);
  if (!editable) return null;
  if (!editing) return <div className={styles.tools}>
    <Button type="button" size="compact" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" />{t("Edit")}</Button>
    <DeleteDialog quiet label={t("Delete")} title={t("Delete {name}?", { name: product.name })} description={t("It leaves the store for good. Past orders and invoices keep their lines.")} action={deleteStoreProduct.bind(null, product.id)} />
  </div>;
  return <form action={action} className="form-stack" style={{ padding: "0 14px 14px" }}>
    <Fields product={product} state={state} categories={categories} />
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className={styles.tools} style={{ padding: 0 }}><Button variant="primary" size="compact" disabled={busy}>{busy ? t("Saving…") : t("Save")}</Button>
      <Button type="button" size="compact" onClick={() => setEditing(false)}>{t("Cancel")}</Button></div>
  </form>;
}
