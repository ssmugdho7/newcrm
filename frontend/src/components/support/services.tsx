"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Button, Panel } from "@/components/ui";
import { removeSupportService, saveSupportService } from "@/lib/support-actions";
import type { SupportService, TicketActionState } from "@/lib/support";

function ServiceForm({ service }: { service?: SupportService }) {
  const t = useT();
  const [name, setName] = useState(service?.name ?? "");
  const [state, action, busy] = useActionState(async (previous: TicketActionState, data: FormData) => {
    const result = await saveSupportService(service?.id ?? null, previous, data);
    if (result.saved && !service) setName("");
    return result;
  }, {});
  return <form action={action} onReset={(event) => event.preventDefault()}>
    <label className="field">{t("Name")}<input name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} aria-label={t("Name for {label}", { label: service?.name ?? t("new service") })} /></label>
    <Button type="submit" size="compact" variant={service ? "secondary" : "primary"} disabled={busy}>{service ? (busy ? t("Saving…") : t("Save")) : <><Plus size={14} aria-hidden="true" />{busy ? t("Adding…") : t("Add service")}</>}</Button>
    {state.message && <small className="field-error" role="alert">{t(state.message)}</small>}
    {state.saved && <small className="visually-hidden" role="status">{t("Saved")}</small>}
  </form>;
}

/** What a ticket can be about, such as warranty or billing. */
export function ServicesPanel({ services, editable }: { services: SupportService[]; editable: boolean }) {
  const t = useT();
  const used = (service: SupportService) => service.tickets_count === 1 ? t("1 ticket") : t("{count} tickets", { count: service.tickets_count });
  return <Panel className="profile-card" aria-labelledby="services-heading"><h2 id="services-heading">{t("Services")}</h2>
    <p className="muted">{t("What a ticket is about, such as a warranty visit or a billing question. Only staff see it.")}</p>
    {!editable && !services.length && <p className="work-empty">{t("No services yet.")}</p>}
    <ul className="option-list">{services.map((service) => <li key={service.id}>{editable ? <ServiceForm service={service} /> : <strong>{service.name}</strong>}
      <span className="option-order"><small className="muted">{used(service)}</small>
        {editable && <DeleteDialog label={t("Remove")} title={t("Remove {name}?", { name: service.name })} quiet description={t("Tickets with it stay, without a service.")} action={removeSupportService.bind(null, service.id)} />}</span></li>)}
      {editable && <li key={`new-${services.length}`}><ServiceForm /></li>}</ul>
  </Panel>;
}
