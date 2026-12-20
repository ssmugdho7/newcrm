import { AddonCard } from "@/components/addons/addon-card";
import styles from "@/components/addons/addon-card.module.css";
import { IntegrationCard } from "@/components/addons/integration-card";
import { crmApi, requireAdmin } from "@/lib/api";
import type { Addon } from "@/lib/addons";
import type { Integration } from "@/lib/integrations";

export const metadata = { title: "Add-ons and connections" };

/**
 * Two plain lists: outside services to connect (with their keys, typed in here) and optional features to install.
 * Each card says what it gives and what changes when it is turned off.
 */
export default async function AddonsPage() {
  await requireAdmin();
  const [{ data: modules }, { data: services }] = await Promise.all([
    crmApi<{ data: Addon[] }>("/addons"),
    crmApi<{ data: Integration[] }>("/integrations"),
  ]);
  const connected = services.filter((service) => service.status === "connected").length;
  const installed = modules.filter((module) => module.installed && !module.dependency_only).length;
  const features = modules.filter((module) => !module.dependency_only || module.installed);
  const order = { incomplete: 0, off: 1, connected: 2 };
  const sorted = [...services].sort((a, b) => order[a.status] - order[b.status]);

  return <div className={styles.catalogue}>
    <div className="page-heading">
      <div><h1>Add-ons and connections</h1>
        <p>Connect the outside services the CRM works with, and choose which optional features to use. Each card says what you get and what changes if you turn it off. Nothing here deletes your records.</p></div>
    </div>
    <p className={styles.summary}>
      <span className={`pill ${connected ? "pill-won" : ""}`}>{connected} of {services.length} services connected</span>
      <span className="pill">{installed} optional {installed === 1 ? "feature" : "features"} installed</span>
    </p>
    <section className={styles.section} aria-labelledby="services-heading">
      <h2 id="services-heading">Services</h2>
      <p>Each service needs keys from its own website. Press <strong>Connect</strong>, follow the steps, then <strong>Save and test</strong>: the CRM checks the keys straight away.</p>
      <div className={styles.grid}>{sorted.map((service) => <IntegrationCard key={service.key} integration={service} />)}</div>
    </section>
    <section className={styles.section} aria-labelledby="features-heading">
      <h2 id="features-heading">Optional features</h2>
      <p>Install a feature to add it to the staff workspace. Uninstalling hides it and keeps its settings for next time.</p>
      <div className={styles.grid}>{features.map((addon) => <AddonCard key={addon.key} addon={addon} />)}</div>
    </section>
  </div>;
}
