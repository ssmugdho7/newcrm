"use client";
import { useActionState, useState } from "react";
import { Minus, Plus, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { placeStoreOrder } from "@/lib/store-actions";
import { byCategory, money, optionName, type StoreProduct } from "@/lib/store";
import { ProductCard } from "./product-card";
import styles from "./store.module.css";

/** The portal store: choose how many of each service, see the total, and order. */
export function OrderForm({ products }: { products: StoreProduct[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(placeStoreOrder, {});
  const [cart, setCart] = useState<Record<number, number>>({});
  const [choice, setChoice] = useState<Record<number, string>>({});
  const price = (product: StoreProduct) => product.options.find((option) => String(option.id) === choice[product.id])?.price_cents ?? product.current_price_cents;
  const set = (id: number, value: number) => setCart((current) => ({ ...current, [id]: Math.max(0, Math.min(99, Number.isFinite(value) ? Math.round(value) : 0)) }));
  const total = products.reduce((sum, product) => sum + (cart[product.id] ?? 0) * price(product), 0);
  const count = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  return <form action={action}>
    {byCategory(products).map(([category, items]) => <section key={category} className={styles.group} aria-label={category || t("Other services")}>
      {category && <h2>{category}</h2>}
      <ul className={styles.grid}>{items.map((product) => <ProductCard key={product.id} product={product}>
        {product.options.length > 0 && <label className="field">{t("Choose an option")}
          <select name={`opt.${product.id}`} value={choice[product.id] ?? ""} onChange={(event) => setChoice((current) => ({ ...current, [product.id]: event.target.value }))}>
            <option value="">{t("Standard")} · {money(product.current_price_cents)}</option>
            {product.options.map((option) => <option key={option.id} value={option.id}>{optionName(option)} · {money(option.price_cents)}</option>)}
          </select></label>}
        <div className={styles.qty}>
          <button type="button" className="icon-button" aria-label={t("One less {name}", { name: product.name })} onClick={() => set(product.id, (cart[product.id] ?? 0) - 1)} disabled={!cart[product.id]}><Minus size={16} aria-hidden="true" /></button>
          <label className="visually-hidden" htmlFor={`qty-${product.id}`}>{t("How many {name}", { name: product.name })}</label>
          <input id={`qty-${product.id}`} name={`qty.${product.id}`} type="number" inputMode="numeric" min={0} max={99} value={cart[product.id] ?? 0} onChange={(event) => set(product.id, Number(event.target.value))} />
          <button type="button" className="icon-button" aria-label={t("One more {name}", { name: product.name })} onClick={() => set(product.id, (cart[product.id] ?? 0) + 1)}><Plus size={16} aria-hidden="true" /></button>
        </div>
      </ProductCard>)}</ul>
    </section>)}
    <label className="field" style={{ marginTop: 18 }}>{t("Notes for our team (optional)")}<textarea name="notes" rows={3} maxLength={1000} placeholder={t("Gate code, best time to come, anything we should know")} /></label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className={styles.summary} aria-live="polite">
      <span>{count === 0 ? t("Nothing chosen yet") : t("{count} items", { count })} · <strong>{money(total)}</strong></span>
      <Button variant="primary" disabled={pending || count === 0}><ShoppingCart size={16} aria-hidden="true" />{pending ? t("Ordering…") : t("Place order")}</Button>
    </div>
    <p className="muted">{t("Your order becomes an invoice on your account. You can pay it online right away or later.")}</p>
  </form>;
}
