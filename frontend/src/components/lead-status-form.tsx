"use client";
import { InstantSelect } from "@/components/instant-select";
import { useT } from "@/components/i18n-provider";
import type { Lead } from "@/lib/crm";
import { moveLead } from "@/lib/lead-actions";
import { statusPill, type LeadCatalog } from "@/lib/leads";

/** The lead's status as a list that saves as soon as another one is chosen. */
export function LeadStatusForm({ lead, catalog }: { lead: Pick<Lead, "id" | "name" | "status">; catalog: LeadCatalog }) {
  const t = useT();
  return <InstantSelect label={t("Status for {name}", { name: lead.name })} name="status" value={lead.status} options={catalog.statuses.map(({ key, name }) => ({ value: key, label: name }))} pill={(status) => statusPill(catalog, status)} save={moveLead.bind(null, lead.id)} />;
}
