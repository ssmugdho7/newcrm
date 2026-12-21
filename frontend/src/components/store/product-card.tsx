import type { ReactNode } from "react";
import { ImageOff } from "lucide-react";
import { imageUrl, money, type StoreProduct } from "@/lib/store";
import styles from "./store.module.css";

/** One product in the store: picture, name, price (with the regular price struck through during a sale) and description. */
export function ProductCard({ product, children, footer, dimmed }: { product: StoreProduct; children?: ReactNode; footer?: ReactNode; dimmed?: boolean }) {
  const onSale = product.current_price_cents < product.price_cents;
  const prices = [product.current_price_cents, ...product.options.map((option) => option.price_cents)];
  const range = product.options.length > 0 && Math.min(...prices) !== Math.max(...prices) ? [Math.min(...prices), Math.max(...prices)] as const : null;
  return <li className={`panel ${styles.card}${dimmed ? ` ${styles.hidden}` : ""}`}>
    {/* eslint-disable-next-line @next/next/no-img-element -- streamed from the API, sizes vary */}
    {product.has_image ? <img className={styles.picture} src={imageUrl(product)} alt="" loading="lazy" /> : <span className={styles.blank}><ImageOff size={22} aria-hidden="true" /></span>}
    <div className={styles.body}>
      <h3>{product.name}</h3>
      <span className={styles.price}>{range ? <>{money(range[0])} – {money(range[1])}</> : money(product.current_price_cents)}{product.unit && <small className="muted">/ {product.unit}</small>}{onSale && !range && <span className={styles.was}>{money(product.price_cents)}</span>}</span>
      {product.description && <p>{product.description}</p>}
      {children}
    </div>
    {footer}
  </li>;
}
