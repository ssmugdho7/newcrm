"use client";
import Link from "@/platform/link";
import { useActionState } from "react";
import { Upload } from "lucide-react";
import { FileField } from "@/components/file-field";
import { Button, buttonClass } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { megabytes } from "@/lib/files";
import { importStatement } from "@/lib/bank-actions";
import type { FeedAccount } from "@/lib/bank";
import { accountLabel } from "@/lib/accounting";

/** Uploads the CSV file a bank or card lets people download. */
export function BankImportForm({ accounts, account }: { accounts: FeedAccount[]; account: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(importStatement, {});
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <form action={action} className="form-stack">
    <label className="field">{t("Account in your books")}<select name="ledger_account_id" required defaultValue={account || (accounts.length === 1 ? String(accounts[0].id) : "")}>
      <option value="">{t("Choose the account")}</option>{accounts.map((item) => <option key={item.id} value={item.id}>{accountLabel(item)}</option>)}</select>{error("ledger_account_id")}</label>
    <FileField name="file" label={t("CSV file from your bank")} accept=".csv,text/csv" required maxBytes={megabytes(2)} keep error={error("file")}
      hint={t("On the bank's website, open the account, choose Download or Export, and pick CSV. Up to 5,000 transactions. A file that overlaps the last one is fine: nothing comes in twice.")} />
    <label className="field">{t("In the file, money going out is shown")}<select name="money_out" defaultValue="minus">
      <option value="minus">{t("With a minus sign, or in its own column (most banks)")}</option>
      <option value="plus">{t("Without a minus sign (American Express, Discover)")}</option></select></label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Link className={buttonClass()} href="/admin/accounting/bank">{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? t("Bringing them in…") : t("Bring them in")}</Button></div>
  </form>;
}
