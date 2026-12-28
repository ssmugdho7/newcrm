import Link from "@/platform/link";
import { Button, Panel, buttonClass } from "@/components/ui";
import { FileTable } from "@/components/customer-files/file-table";
import { AddLinkForm, UploadFileForm } from "@/components/customer-files/forms";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { fileId, filePage, type Account, type CustomerFile, type FilesQuery } from "@/lib/customer-files";
import type { Page } from "@/lib/crm";
import styles from "@/components/customer-files/files.module.css";

export const generateMetadata = translatedTitle("Customer files");

export default async function AdminFiles({ searchParams }: { searchParams: Promise<FilesQuery> }) {
  const t = await getT();
  await requirePermission("files.manage");
  const query = await searchParams;
  const accountId = typeof query.account === "string" ? fileId(query.account) : null;
  const search = typeof query.q === "string" ? query.q.slice(0, 120).trim() : "";
  const page = filePage(query.page);
  const accountsQuery = new URLSearchParams({ q: search, page: String(filePage(query.accounts)) });
  const filesQuery = new URLSearchParams({ page: String(page) });
  if (accountId) filesQuery.set("customer_account_id", String(accountId));
  const [accountDirectory, files] = await Promise.all([
    crmApi<Page<Account>>(`/files/accounts?${accountsQuery}`),
    crmApi<Page<CustomerFile>>(`/files?${filesQuery}`),
  ]);
  const selected = accountId && (accountDirectory.data.find((account) => account.id === accountId)
    ?? (await crmApi<{ data: { id: number; name: string } }>(`/customers/${accountId}`).catch(() => null))?.data);

  function href(params: Record<string, string>) {
    const query = new URLSearchParams({ ...(search ? { q: search } : {}), ...(accountId ? { account: String(accountId) } : {}), ...params });
    return `/admin/files?${query}`;
  }

  return <>
    <div className="page-heading"><div><h1>{t("Customer files")}</h1><p>{t("Manage account uploads and control what customers can download.")}</p></div></div>
    <div className={styles.stack}>
      <Panel className={styles.block}>
        <h2>{selected ? selected.name : t("Choose a customer account")}</h2>
        {selected ? <>
          <p><Link href="/admin/files">{t("Choose a different account")}</Link></p>
          <UploadFileForm accountId={selected.id} />
          <AddLinkForm accountId={selected.id} />
        </> : <>
          <form action="/admin/files" className={styles.actions}>
            <label htmlFor="find-account" className="visually-hidden">{t("Find a customer account")}</label>
            <input id="find-account" type="search" name="q" defaultValue={search} maxLength={120} placeholder={t("Search customer accounts")} />
            <Button>{t("Search")}</Button>
          </form>
          {accountDirectory.data.length ? <ul className={styles.accounts}>{accountDirectory.data.map((account) => <li key={account.id}>
            <Link className={buttonClass({ size: "compact" })} href={href({ account: String(account.id) })}>{account.name}</Link>
          </li>)}</ul> : <p className={styles.muted}>{t("No matching accounts.")}</p>}
          <nav className="pager" aria-label={t("Accounts")}>
            {accountDirectory.meta.current_page > 1 && <Link href={href({ accounts: String(accountDirectory.meta.current_page - 1) })}>{t("Previous accounts")}</Link>}
            {accountDirectory.meta.current_page < accountDirectory.meta.last_page && <Link href={href({ accounts: String(accountDirectory.meta.current_page + 1) })}>{t("More accounts")}</Link>}
          </nav>
        </>}
      </Panel>
      <Panel>
        <div className="panel-heading"><h2>{selected ? t("Files for {name}", { name: selected.name }) : t("All customer files")}</h2></div>
        <FileTable rows={files.data} admin />
        {files.meta.last_page > 1 && <nav className="table-footer" data-rows={files.meta.total} data-pages={files.meta.last_page} aria-label={t("File pages")}>
          {page > 1 && <Link href={href({ page: String(page - 1) })}>{t("Previous files")}</Link>}
          {page < files.meta.last_page && <Link href={href({ page: String(page + 1) })}>{t("More files")}</Link>}
        </nav>}
      </Panel>
    </div>
  </>;
}
