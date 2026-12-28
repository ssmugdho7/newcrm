import Link from "@/platform/link";
import { redirect } from "@/platform/navigation";
import { Cloud, Globe, Mail, Forward } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, DataTable, Panel, buttonClass } from "@/components/ui";
import { ForwarderCreateForm, HostingConnectionForm, MailboxCreateForm, MailboxEditForms } from "@/components/hosting/forms";
import { ApiError, crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import { deleteForwarder, deleteMailbox, disconnectHosting } from "@/lib/hosting-actions";
import type { Forwarder, HostingConnection, HostingDomain, Mailbox } from "@/lib/hosting-types";
import styles from "./page.module.css";

export const generateMetadata = translatedTitle("Hosting");

type Query = { view?: string; domain?: string; mailbox?: string };

async function hostingList<T>(path: string) {
  try {
    const { data } = await crmApi<{ data: T[] }>(path);
    return { data, failed: false };
  } catch (error) {
    if (error instanceof ApiError && [409, 429, 502, 503].includes(error.status)) {
      return { data: [], failed: true };
    }
    throw error;
  }
}

export default async function HostingPage({ searchParams }: { searchParams: Promise<Query> }) {
  const t = await getT();
  await requireAdmin();
  const params = await searchParams;
  const view = params.view === "domains" || params.view === "forwarders" ? params.view : "mailboxes";
  const { data: connection } = await crmApi<{ data: HostingConnection }>("/hosting/connection").catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) redirect("/admin/addons?view=integrations");
    throw error;
  });
  const [domains, mailboxes] = connection.connected
    ? await Promise.all([
        hostingList<HostingDomain>("/hosting/domains"),
        view === "mailboxes" ? hostingList<Mailbox>("/hosting/mailboxes") : Promise.resolve({ data: [], failed: false }),
      ])
    : [{ data: [] as HostingDomain[], failed: false }, { data: [] as Mailbox[], failed: false }];
  const domain = domains.data.find((entry) => entry.name === params.domain)?.name ?? domains.data[0]?.name;
  const forwarders = view === "forwarders" && domain
    ? await hostingList<Forwarder>(`/hosting/forwarders?${new URLSearchParams({ domain })}`)
    : { data: [], failed: false };
  const selectedMailbox = mailboxes.data.find((mailbox) => mailbox.address === params.mailbox);

  return <>
    <header className="page-heading"><div>
      <p className="eyebrow">{t("Administration")}</p>
      <h1>{t("Hosting")}</h1>
      <p>{t("Manage Bluehost cPanel mailboxes, forwarders and domains from your CRM.")}</p>
    </div></header>
    <Panel className={styles.section}>
      <div className={styles.heading}><Cloud size={19} /><h2>{t("cPanel connection")}</h2>
        <span className={`pill ${connection.connected ? "pill-won" : "pill-new"}`}>{connection.connected ? t("Connected") : t("Disconnected")}</span>
      </div>
      {connection.origin ? <>
        <p>{t("Server")} <strong>{connection.origin}</strong>{connection.username && <> {t("as")} <strong>{connection.username}</strong></>}</p>
        <details open={!connection.connected}>
          <summary>{connection.connected ? t("Update connection credentials") : t("Set up connection credentials")}</summary>
          <div className={styles.details}>
            <p>{t("Create an API token in cPanel under")} <strong>{t("Security → Manage API Tokens")}</strong>, {t("then enter it here.")}</p>
            <HostingConnectionForm username={connection.username} />
          </div>
        </details>
      </> : <p>{t("Set")} <code>CPANEL_ORIGIN</code> {t("in the Laravel environment to your Bluehost cPanel HTTPS address to connect.")}</p>}
      {connection.stored_connection && <DeleteDialog
        label={t("Disconnect")}
        title={t("Remove cPanel connection?")}
        description={t("This removes the saved token from the CRM. Mailboxes and forwarding stay active on Bluehost. Revoke the token in cPanel if you no longer need it.")}
        action={disconnectHosting} submitLabel={t("Disconnect cPanel")} quiet
      />}
    </Panel>

    {connection.connected && <>
      <nav className={styles.tabs} aria-label={t("Hosting tools")}>
        <Link prefetch={false} href="/admin/hosting" className={view === "mailboxes" ? styles.selected : ""} aria-current={view === "mailboxes" ? "page" : undefined}><Mail size={16} /> {t("Mailboxes")}</Link>
        <Link prefetch={false} href="/admin/hosting?view=forwarders" className={view === "forwarders" ? styles.selected : ""} aria-current={view === "forwarders" ? "page" : undefined}><Forward size={16} /> {t("Forwarders")}</Link>
        <Link prefetch={false} href="/admin/hosting?view=domains" className={view === "domains" ? styles.selected : ""} aria-current={view === "domains" ? "page" : undefined}><Globe size={16} /> {t("Domains")}</Link>
      </nav>
      {domains.failed && <p role="alert" className="notice error">{t("The cPanel domains could not be loaded. Verify the credentials and try again.")}</p>}
      {view === "mailboxes" && <>
        {selectedMailbox && <Panel className={styles.section}>
          <div className={styles.heading}><h2>{t("Manage {address}", { address: selectedMailbox.address })}</h2><Link prefetch={false} href="/admin/hosting">{t("Close")}</Link></div>
          <MailboxEditForms address={selectedMailbox.address} quota={selectedMailbox.quota_mb} />
        </Panel>}
        {!!domains.data.length && <Panel className={styles.section}>
          <h2>{t("Create mailbox")}</h2>
          <MailboxCreateForm domains={domains.data} />
        </Panel>}
        <Panel><div className="panel-heading"><div><h2>{t("Mailboxes")}</h2><p>{t("Storage use and mailbox controls")}</p></div></div>
          {mailboxes.failed ? <p className={styles.section} role="alert">{t("cPanel could not load the mailboxes.")}</p> : mailboxes.data.length ? <DataTable label={t("Bluehost mailboxes")} className={styles.table}>
            <thead><tr><th scope="col">{t("Mailbox")}</th><th scope="col">{t("Storage used")}</th><th scope="col">{t("Storage limit")}</th><th scope="col">{t("Actions")}</th></tr></thead>
            <tbody>{mailboxes.data.map((mailbox) => <tr key={mailbox.address}>
              <th scope="row">{mailbox.address}</th><td>{mailbox.usage ?? "—"}</td><td>{mailbox.quota ?? "—"}</td>
              <td><div className={styles.actions}>
                <Link prefetch={false} href={`/admin/hosting?${new URLSearchParams({ mailbox: mailbox.address })}`} className={buttonClass({ size: "compact" })}>{t("Manage")}<span className="visually-hidden"> {mailbox.address}</span></Link>
                <DeleteDialog label={t("Delete {address}", { address: mailbox.address })} title={t("Delete {address}?", { address: mailbox.address })}
                  description={t("cPanel will permanently delete this mailbox and its stored messages. CRM Trash only holds CRM records.")}
                  action={deleteMailbox.bind(null, mailbox.address)} submitLabel={t("Delete mailbox")} quiet />
              </div></td>
            </tr>)}</tbody>
          </DataTable> : <p className="empty-state">{t("No mailboxes found on this cPanel account.")}</p>}
        </Panel>
      </>}
      {view === "forwarders" && <Panel className={styles.section}>
        <h2>{t("Mail forwarders")}</h2>
        {domain ? <>
          <form action="/admin/hosting" className={styles.filter}>
            <input type="hidden" name="view" value="forwarders" />
            <label className="field">{t("Source domain")} <select name="domain" defaultValue={domain}>{domains.data.map(({ name }) => <option key={name} value={name}>{name}</option>)}</select></label>
            <Button variant="secondary" type="submit">{t("View domain")}</Button>
          </form>
          <ForwarderCreateForm key={domain} domain={domain} />
          {forwarders.failed ? <p role="alert">{t("cPanel could not load the forwarders for this domain.")}</p> : forwarders.data.length ? <DataTable label={t("Bluehost email forwarders")} className={styles.table}>
            <thead><tr><th scope="col">{t("From")}</th><th scope="col">{t("Destination")}</th><th scope="col">{t("Actions")}</th></tr></thead>
            <tbody>{forwarders.data.map((forwarder) => <tr key={`${forwarder.address}:${forwarder.destination}`}>
              <th scope="row">{forwarder.address}</th><td>{forwarder.destination}</td>
              <td>{forwarder.editable ? <DeleteDialog
                label={t("Remove forwarding from {address} to {destination}", { address: forwarder.address, destination: forwarder.destination })} title={t("Remove this forwarder?")}
                description={t("New mail to {address} will stop forwarding to {destination}.", { address: forwarder.address, destination: forwarder.destination })}
                action={deleteForwarder.bind(null, forwarder.address, forwarder.destination)} submitLabel={t("Remove forwarder")} quiet
              /> : t("Manage in cPanel")}</td>
            </tr>)}</tbody>
          </DataTable> : <p className="empty-state">{t("No forwarders for {domain}.", { domain })}</p>}
        </> : <p>{t("No eligible domains were returned by cPanel.")}</p>}
      </Panel>}
      {view === "domains" && <Panel>
        <div className="panel-heading"><div><h2>{t("Hosted domains")}</h2><p>{t("Domains and aliases reported by cPanel")}</p></div></div>
        {domains.data.length ? <DataTable label={t("Bluehost hosted domains")} className={styles.table}>
          <thead><tr><th scope="col">{t("Domain")}</th><th scope="col">{t("Type")}</th></tr></thead>
          <tbody>{domains.data.map((entry) => <tr key={entry.name}><th scope="row">{entry.name}</th><td>{entry.type}</td></tr>)}</tbody>
        </DataTable> : <p className="empty-state">{t("No hosted domains to display.")}</p>}
      </Panel>}
    </>}
  </>;
}
