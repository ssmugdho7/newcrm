"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Download, Send } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { SendDialog } from "@/components/send-dialog";
import { Button, buttonClass } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { sendStatement } from "@/lib/customer-actions";

type Props = { customer: number; range: { from: string; to: string }; contacts: { id: number; name: string; email: string; usual: boolean }[]; canSend: boolean };

/** Print, the PDF and the email for the statement that is on the page. */
export function StatementTools({ customer, range, contacts, canSend }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState("");
  return <>
    <PrintButton label={t("Print")} />
    <a className={buttonClass()} href={`/statement-pdf/${customer}?${new URLSearchParams(range)}`}><Download size={16} aria-hidden="true" />{t("PDF")}</a>
    {canSend && <Button type="button" onClick={() => setOpen(true)}><Send size={16} aria-hidden="true" />{t("Email")}</Button>}
    {sent && <p className="notice success" role="status">{sent}</p>}
    {open && createPortal(<SendDialog title={t("Email the statement")} customer={customer} contacts={contacts} pdfAlways messageHint={t("Hello, here is your account statement.")} action={sendStatement.bind(null, customer, range)} onClose={() => setOpen(false)} onSent={(message) => setSent(message ?? "")} />, document.body)}
  </>;
}
