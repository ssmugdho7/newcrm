"use client";
import { InstantSelect } from "@/components/instant-select";
import { useT } from "@/components/i18n-provider";
import { ListPlus } from "@/components/lists/list-plus";
import type { Lead } from "@/lib/crm";
import { moveLead } from "@/lib/lead-actions";
import { statusPill, type LeadCatalog } from "@/lib/leads";

type Props = { lead: Pick<Lead, "id" | "name" | "status">; catalog: LeadCatalog; /** With the "+" for a status that isn't there yet. */ plus?: boolean };

/** The lead's status as a list that saves as soon as another one is chosen. */
export function LeadStatusForm({ lead, catalog, plus }: Props) {
  const t = useT();
  const list = <InstantSelect label={t("Status for {name}", { name: lead.name })} name="status" value={lead.status} options={catalog.statuses.map(({ key, name }) => ({ value: key, label: name }))} pill={(status) => statusPill(catalog, status)} save={moveLead.bind(null, lead.id)} />;
  // The page brings the names along, so only a new one has something left to do here.
  return plus ? <span className="beside">{list}<ListPlus list="lead-statuses" onRenamed={() => {}} onAdded={({ value }) => void moveLead(lead.id, value)} /></span> : list;
}
