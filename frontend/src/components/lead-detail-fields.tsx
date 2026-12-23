"use client";
import { useState } from "react";
import type { Lead } from "@/lib/crm";
import { toLocalInput } from "@/lib/follow-up";
import { useT } from "@/components/i18n-provider";

type Errors = Record<string, string[]> | undefined;

const fields = [
  { name: "company", label: "Company", max: 200, autoComplete: "organization" },
  { name: "title", label: "Job title", max: 100, autoComplete: "organization-title" },
  { name: "value", label: "Estimated value (USD)", max: 16, inputMode: "decimal" as const, error: "value_cents" },
  { name: "website", label: "Website", max: 255, autoComplete: "url" },
  { name: "address", label: "Street address", max: 1000, autoComplete: "street-address", wide: true },
  { name: "city", label: "City", max: 100, autoComplete: "address-level2" },
  { name: "state", label: "State", max: 100, autoComplete: "address-level1" },
  { name: "zip", label: "ZIP code", max: 20, autoComplete: "postal-code" },
  { name: "country", label: "Country", max: 100, autoComplete: "country-name" },
  { name: "language", label: "Language", max: 40 },
  { name: "tags", label: "Tags (comma separated)", max: 900, wide: true },
] as const;

function initialValues(lead?: Partial<Lead>): Record<string, string> {
  return {
    company: lead?.company ?? "", title: lead?.title ?? "", website: lead?.website ?? "", address: lead?.address ?? "",
    city: lead?.city ?? "", state: lead?.state ?? "", zip: lead?.zip ?? "", country: lead?.country ?? "",
    value: lead?.value_cents == null ? "" : String(lead.value_cents / 100), tags: (lead?.tags ?? []).join(", "),
    description: lead?.description ?? "", language: lead?.language ?? "",
  };
}

/** Legacy lead details (company, address, value, tags, description, public). Values stay put after a failed save. */
export function LeadDetailFields({ lead, errors }: { lead?: Partial<Lead>; errors: Errors }) {
  const t = useT();
  const [values, setValues] = useState(() => initialValues(lead));
  const [isPublic, setPublic] = useState(lead?.is_public ?? false);
  const [contacted, setContacted] = useState(lead?.last_contacted_at ? toLocalInput(lead.last_contacted_at) : "");
  const error = (name: string) => {
    const message = errors?.[name]?.[0] ?? (name === "tags" ? Object.entries(errors ?? {}).find(([key]) => key.startsWith("tags."))?.[1][0] : undefined);
    return message && <small className="field-error" id={`error-${name}`}>{t(message)}</small>;
  };
  return <>
    <div className="form-grid">
      {fields.map((item) => {
        const errorKey = "error" in item ? item.error : item.name;
        return <label key={item.name} className={`field${"wide" in item ? " field-wide" : ""}`}>{t(item.label)}
          <input name={item.name} maxLength={item.max} value={values[item.name]} autoComplete={"autoComplete" in item ? item.autoComplete : "off"}
            inputMode={"inputMode" in item ? item.inputMode : undefined}
            aria-invalid={Boolean(errors?.[errorKey])} aria-describedby={errors?.[errorKey] ? `error-${errorKey}` : undefined}
            onChange={(event) => setValues({ ...values, [item.name]: event.target.value })} />
          {error(errorKey)}
        </label>;
      })}
      {lead && <label className="field">{t("Last contact")}<input type="datetime-local" name="last_contacted_at" value={contacted} onChange={(event) => setContacted(event.target.value)} />{error("last_contacted_at")}</label>}
      <label className="field field-wide">{t("Description")}
        <textarea name="description" rows={4} maxLength={10000} value={values.description}
          onChange={(event) => setValues({ ...values, description: event.target.value })} />{error("description")}
      </label>
    </div>
    {!lead && <label className="checkbox-row"><input type="checkbox" name="contacted_today" /> {t("Contacted today")}</label>}
    <label className="switch-row"><input type="checkbox" role="switch" name="is_public" checked={isPublic} onChange={(event) => setPublic(event.target.checked)} />
      <span><strong>{t("Public lead")}</strong><small>{t("Every staff member can see it. Only its creator, assignees and lead managers can change it.")}</small></span></label>
  </>;
}
