import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { LogIn } from "lucide-react";
import { Brand } from "@/components/brand";
import { ProductCard } from "@/components/store/product-card";
import styles from "@/components/store/store.module.css";
import { buttonClass } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import { byCategory, type StoreCatalog } from "@/lib/store";

export const metadata = { title: "Our services" };

/** The public store (the legacy /products/client). Ordering happens in the customer portal. */
export default async function Store() {
  const catalog = await crmApi<StoreCatalog>("/public/store", { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <div className="portal">
    <header className="portal-header"><Brand /><Link className={buttonClass({ variant: "primary" })} href="/sign-in"><LogIn size={16} aria-hidden="true" />Sign in to order</Link></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading"><div><h1>Our services</h1><p>{catalog.meta.intro ?? "Prices for common jobs. Sign in to your customer account to order, and pay online when you're ready."}</p></div></div>
      {catalog.data.length === 0 && <p className="muted">Nothing is for sale right now.</p>}
      {byCategory(catalog.data).map(([category, products]) => <section key={category} className={styles.group} aria-label={category || "Other services"}>
        {category && <h2>{category}</h2>}
        <ul className={styles.grid}>{products.map((product) => <ProductCard key={product.id} product={product} />)}</ul>
      </section>)}
      <p><Link href="/register">New here? Create a customer account.</Link></p>
    </main>
  </div>;
}
