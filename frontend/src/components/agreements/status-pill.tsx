import { agreementStatuses, agreementTone, type Agreement } from "@/lib/agreements";
import { useT } from "#use-t";

export function AgreementStatusPill({ agreement }: { agreement: Agreement }) {
  const t = useT();
  return agreement.expired
    ? <span className="pill pill-closed">{t("Expired")}</span>
    : <span className={`pill ${agreementTone[agreement.status]}`}>{t(agreementStatuses[agreement.status])}</span>;
}
