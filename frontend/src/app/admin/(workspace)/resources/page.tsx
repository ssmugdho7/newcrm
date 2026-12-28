import { notFound } from "@/platform/navigation";
import { ExternalLink, FolderOpen } from "lucide-react";
import styles from "@/components/addons/addon-card.module.css";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { Panel } from "@/components/ui";
import type { QuickResources } from "@/lib/addons";

export const generateMetadata = translatedTitle("Quick resources");

export default async function ResourcesPage() {
  const t = await getT();
  await requireUser("staff");
  let resources: QuickResources;
  try {
    const result = await crmApi<{ data: QuickResources }>("/addons/quick-resources");
    resources = result.data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const links = [
    { label: resources.link_label, href: resources.link_url },
    { label: resources.secondary_label, href: resources.secondary_url },
  ].flatMap(({ label, href }) => label && href ? [{ label, href }] : []);

  return <>
    <div className="page-heading">
      <div><h1>{resources.title}</h1>{resources.description && <p>{resources.description}</p>}</div>
    </div>
    {links.length ? <section className={styles.grid} aria-label={t("Resource links")}>
      {links.map(({ label, href }, index) => <a className={`panel ${styles.card} ${styles.resourceLink}`} href={href} key={index}>
        <ExternalLink size={18} aria-hidden="true" /> {label}
      </a>)}
    </section> : <Panel className="empty-state"><FolderOpen size={26} /><h2>{t("No resource links yet")}</h2></Panel>}
  </>;
}
