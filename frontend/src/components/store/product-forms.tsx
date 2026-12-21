"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, buttonClass } from "@/components/ui";
import { deleteStoreProduct, saveStoreProduct } from "@/lib/store-actions";
import { optionLines, type StoreProduct, type StoreState } from "@/lib/store";
import styles from "./store.module.css";

const dollars = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);

function Fields({ product, state, categories }: { product?: StoreProduct; state: StoreState; categories: string[] }) {
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <>
    <div className="form-grid">
      <label className="field">Name<input name="name" required maxLength={180} defaultValue={product?.name} placeholder="Gutter cleaning" />{error("name")}</label>
      <label className="field">Category<input name="category" maxLength={120} list="store-categories" defaultValue={product?.category ?? ""} placeholder="Cleaning" />{error("category")}</label>
      <label className="field">Price ($)<input name="price" required inputMode="decimal" maxLength={12} defaultValue={dollars(product?.price_cents)} placeholder="450" />{error("price_cents") || error("price")}</label>
      <label className="field">Per (optional)<input name="unit" maxLength={40} defaultValue={product?.unit ?? ""} placeholder="visit, room, hour" />{error("unit")}</label>
      <label className="field">Sale price ($, optional)<input name="sale_price" inputMode="decimal" maxLength={12} defaultValue={dollars(product?.sale_price_cents)} />{error("sale_price_cents") || error("sale_price")}</label>
      <label className="field">Sale ends (optional)<input name="sale_ends_on" type="date" defaultValue={product?.sale_ends_on ?? ""} />{error("sale_ends_on")}</label>
      <label className="field field-wide">Description<textarea name="description" rows={3} maxLength={3000} defaultValue={product?.description ?? ""} placeholder="What's included, and for what size of home" />{error("description")}</label>
      <label className="field field-wide">Choices that set the price (optional)<textarea name="options" rows={4} maxLength={12000} defaultValue={product ? optionLines(product.options) : ""} placeholder={"Door size: 2 car garage = 2900\nDoor size: 3 car garage = 4300\nHaul away old door = 550"} />
        <small className="field-hint">One per line. The customer picks one, and its price replaces the regular price.</small>{error("options")}</label>
      <label className="field">Picture (optional)<input name="image" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" /><small className="field-hint">JPEG, PNG or WebP, up to 5 MB.</small>{error("image")}</label>
    </div>
    <datalist id="store-categories">{categories.map((name) => <option key={name} value={name} />)}</datalist>
    {product?.has_image && <label className="checkbox-row"><input type="checkbox" name="remove_image" value="yes" /> Remove the picture</label>}
    <label className="checkbox-row"><input type="checkbox" name="active" value="yes" defaultChecked={product?.active ?? true} /> For sale in the store</label>
  </>;
}

export function NewProduct({ categories }: { categories: string[] }) {
  const [state, action, busy] = useActionState(saveStoreProduct.bind(null, null), {});
  return <details className="saved-reply-add" open={state.saved === false ? true : undefined}>
    <summary className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />Add a product</summary>
    <form action={action} className="panel form-stack" key={state.saved ? state.stamp : "new"}>
      <Fields state={state} categories={categories} />
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      <div><Button variant="primary" disabled={busy}>{busy ? "Adding…" : "Add product"}</Button></div>
    </form>
  </details>;
}

export function ProductTools({ product, categories, editable }: { product: StoreProduct; categories: string[]; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, busy] = useActionState(async (previous: StoreState, form: FormData) => {
    const result = await saveStoreProduct(product.id, previous, form);
    if (result.saved) setEditing(false);
    return result.saved ? {} : result;
  }, {} as StoreState);
  if (!editable) return null;
  if (!editing) return <div className={styles.tools}>
    <Button type="button" size="compact" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" />Edit</Button>
    <DeleteDialog quiet label="Delete" title={`Delete ${product.name}?`} description="It leaves the store for good. Past orders and invoices keep their lines." action={deleteStoreProduct.bind(null, product.id)} />
  </div>;
  return <form action={action} className="form-stack" style={{ padding: "0 14px 14px" }}>
    <Fields product={product} state={state} categories={categories} />
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className={styles.tools} style={{ padding: 0 }}><Button variant="primary" size="compact" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
      <Button type="button" size="compact" onClick={() => setEditing(false)}>Cancel</Button></div>
  </form>;
}
