import { agreementStatuses, agreementTone, type Agreement } from "@/lib/agreements";
import { proposalPill, proposalStates, stateOf } from "@/lib/proposal-list";
import { useT } from "#use-t";

/** Staff read where a proposal stands, as on the board. A customer reads what is expected of them. */
export function AgreementStatusPill({ agreement }: { agreement: Agreement }) {
  const t = useT();
  if (agreement.expired) return <span className="pill pill-closed">{t("Expired")}</span>;
  if (agreement.kind === "proposal" && agreement.stage !== undefined) return <span className={`pill ${proposalPill[stateOf(agreement)]}`}>{t(proposalStates[stateOf(agreement)])}</span>;
  return <span className={`pill ${agreementTone[agreement.status]}`}>{t(agreementStatuses[agreement.status])}</span>;
}
