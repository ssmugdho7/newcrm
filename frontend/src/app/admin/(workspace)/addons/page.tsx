import { AddonCard } from "@/components/addons/addon-card";
import styles from "@/components/addons/addon-card.module.css";
import { CopyValue, IntegrationCard } from "@/components/addons/integration-card";
import { ModuleLockCard } from "@/components/addons/module-lock-card";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import type { Addon, ModuleLocks } from "@/lib/addons";
import type { IntegrationList } from "@/lib/integrations";

export const generateMetadata = translatedTitle("Add-ons and connections");

/** As in docs/email.md, for cPanel's Cron Jobs form (the schedule is chosen there). */
const CRON = "/opt/cpanel/ea-php83/root/usr/bin/php ~/newcrm-api/current/artisan schedule:run";

/**
 * Two plain lists: outside services to connect (with their keys, typed in here) and optional features to install.
 * Each card says what it gives and what changes when it is turned off.
 */
export default async function AddonsPage() {
  const t = await getT();
  await requireAdmin();
  const [{ data: modules }, { data: services, meta }, locks] = await Promise.all([
    crmApi<{ data: Addon[] }>("/addons"),
    crmApi<IntegrationList>("/integrations"),
    crmApi<ModuleLocks>("/module-locks"),
  ]);
  const connected = services.filter((service) => service.status === "connected").length;
  const installed = modules.filter((module) => module.installed && !module.dependency_only).length;
  const features = modules.filter((module) => !module.dependency_only || module.installed);
  const order = { incomplete: 0, off: 1, connected: 2 };
  const sorted = [...services].sort((a, b) => order[a.status] - order[b.status]);

  return <div className={styles.catalogue}>
    <div className="page-heading">
      <div><h1>{t("Add-ons and connections")}</h1>
        <p>{t("Connect the outside services the CRM works with, and choose which optional features to use. Each card says what you get and what changes if you turn it off. Nothing here deletes your records.")}</p></div>
    </div>
    <p className={styles.summary}>
      <span className={`pill ${connected ? "pill-won" : ""}`}>{t("{connected} of {count} services connected", { connected, count: services.length })}</span>
      <span className="pill">{installed === 1 ? t("{installed} optional feature installed", { installed }) : t("{installed} optional features installed", { installed })}</span>
    </p>
    {!meta.jobs_running && <details className="notice warning">
      <summary>{t("Automatic jobs aren't running, so reminders, queued emails and repeating invoices wait.")}</summary>
      <p className={styles.help}>{t("They start when the server runs the command below every minute, or as often as the host allows (Bluehost: every 15 minutes). If your team is still moving over from the old CRM, wait until its own reminder job is off, so nobody gets the same message twice. Then open cPanel, choose Cron Jobs and Once Per Minute (or the shortest time offered), and add it.")}</p>
      <CopyValue label={t("Cron command")} value={CRON} />
      <p className={styles.help}>{t("This message disappears after the first run.")}</p>
    </details>}
    {!meta.email_ready && <p className="notice warning">{t("Email isn't set up on the server, so the CRM can't send any.")}</p>}
    <section className={styles.section} aria-labelledby="locks-heading">
      <h2 id="locks-heading">{t("Modules with a code")}</h2>
      <p>{locks.meta.may_change ? t("A locked module is hidden for everyone. Type its code to unlock it.") : t("A locked module is hidden for everyone. Only the administrator who holds the code can unlock or lock it.")}</p>
      <div className={styles.grid}>{locks.data.map((module) => <ModuleLockCard key={module.key} module={module} mayChange={locks.meta.may_change} />)}</div>
    </section>
    <section className={styles.section} aria-labelledby="services-heading">
      <h2 id="services-heading">{t("Services")}</h2>
      <p>{t("Each service needs keys from its own website. Press")} <strong>{t("Connect")}</strong>, {t("follow the steps, then")} <strong>{t("Save and test")}</strong>: {t("the CRM checks the keys straight away.")}</p>
      <div className={styles.grid}>{sorted.map((service) => <IntegrationCard key={service.key} integration={service} />)}</div>
    </section>
    <section className={styles.section} aria-labelledby="features-heading">
      <h2 id="features-heading">{t("Optional features")}</h2>
      <p>{t("Install a feature to add it to the staff workspace. Uninstalling hides it and keeps its settings for next time.")}</p>
      <div className={styles.grid}>{features.map((addon) => <AddonCard key={addon.key} addon={addon} />)}</div>
    </section>
  </div>;
}
