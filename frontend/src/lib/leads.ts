/** Lead statuses and sources are editable lists in the API (lead_statuses, lead_sources). */
export type LeadStatusOption = { id: number; key: string; name: string; color: string; position: number; outcome: "open" | "won" | "lost" };
export type LeadSourceOption = { id: number; key: string; name: string; position: number };
export type LeadCatalog = { statuses: LeadStatusOption[]; sources: LeadSourceOption[] };
export type LeadNote = { id: number; body: string; author: string; created_at: string; /** "I contacted this lead": when. */ contacted_at: string | null; can_edit: boolean };

const builtInPills = new Set(["new", "contacted", "qualified", "won", "lost"]);

export function statusName(catalog: LeadCatalog, key: string) {
  return catalog.statuses.find((status) => status.key === key)?.name ?? key;
}

export function sourceName(catalog: LeadCatalog, key: string) {
  return catalog.sources.find((source) => source.key === key)?.name ?? key;
}

/** Built-in stages keep their colours; custom stages borrow the colour of their outcome. */
export function statusPill(catalog: LeadCatalog, key: string) {
  if (builtInPills.has(key)) return `pill pill-${key}`;
  const outcome = catalog.statuses.find((status) => status.key === key)?.outcome;
  return outcome === "won" || outcome === "lost" ? `pill pill-${outcome}` : "pill";
}

export function isLeadKey(value: string) {
  return /^[a-z0-9_]{1,40}$/.test(value);
}

export const usdWhole = (cents: number | null) => cents === null ? "—"
  : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
