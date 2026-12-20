export type SolarMonth = { month: number; production_kwh: number; consumption_kwh: number; bill_without_cents: number; bill_with_cents: number; savings_cents: number };
export type SolarFinance = { apr_pct: number; term_months: number; down_payment_cents: number; monthly_payment_cents: number; bill_before_cents: number; bill_after_cents: number; monthly_savings_cents: number; tax_credit_cents: number };
export type SolarEnvironment = { co2_kg: number; trees: number; cars: number };

export type SolarSummary = {
  id: number; name: string; address: string; status: string; source: "google_solar" | "estimate"; system_kw: number; panel_count: number;
  price_cents: number; offset_pct: number; lead: { id: number; name: string } | null; customer: { id: number; name: string } | null;
  proposals: number; created_at: string | null;
};
export type SolarComment = { id: number; author: string; staff: boolean; body: string; created_at: string | null };
export type SolarProposal = {
  id: number; title: string; status: "draft" | "sent" | "accepted" | "declined"; open: boolean; expires_on: string | null; sent_at: string | null; sent_to: string | null;
  accepted_name: string | null; accepted_at: string | null; declined_at: string | null; url: string; comments: SolarComment[];
};
export type SolarAnalysis = SolarSummary & {
  first_name: string; last_name: string | null; email: string | null; phone: string | null; method: string; imagery_quality: string | null;
  utility: string | null; panel: string | null; inverter: string | null; panel_watts: number; annual_consumption_kwh: number; average_monthly_bill_cents: number | null;
  annual_production_kwh: number; year1_savings_cents: number; payback_years: number | null; lifetime_savings_cents: number;
  monthly: SolarMonth[]; finance: SolarFinance; environment: SolarEnvironment; created_by: string | null; report_url: string;
  proposals_list: SolarProposal[]; contracts: { id: number; number: string; title: string; status: string }[];
  google_enabled: boolean; can_make_contracts: boolean; templates: { id: number; name: string }[];
};

export type SolarEquipment = { id: number; kind: "panel" | "inverter" | "battery" | "other"; manufacturer: string; model: string; label: string; watts: number | null; warranty_years: number | null; cost: number | null; sale_price: number | null; active: boolean };
export type SolarUtility = { id: number; name: string; short_name: string | null; service_area: string | null; website: string | null; active: boolean };
export type SolarNumber = { name: string; label: string; min: number; max: number; group: string };
export type SolarSettings = Record<string, number | string | boolean> & { pricing_mode: "panel" | "watt"; required_quality: string; default_state: string; public_enabled: boolean; public_create_lead: boolean };
export type SolarSettingsPage = { settings: SolarSettings; numbers: SolarNumber[]; google_enabled: boolean; calculator_url: string; equipment: SolarEquipment[]; utilities: SolarUtility[] };

/** What a customer sees on their report and proposal links. */
export type SolarReport = {
  company: { name: string; phone: string | null; email: string | null }; first_name: string; address: string; source: string; utility: string | null;
  panel: string | null; inverter: string | null; panel_watts: number; panel_count: number; system_kw: number; annual_consumption_kwh: number; annual_production_kwh: number;
  offset_pct: number; price_cents: number; year1_savings_cents: number; payback_years: number | null; lifetime_savings_cents: number; years: number;
  monthly: SolarMonth[]; finance: SolarFinance; environment: SolarEnvironment; created_at: string | null;
};
export type PublicSolarProposal = {
  title: string; status: SolarProposal["status"]; open: boolean; expires_on: string | null; accepted_name: string | null; accepted_at: string | null; declined_at: string | null;
  comments: SolarComment[]; report: SolarReport;
};
export type SolarCalculator = { company: string; default_state: string; default_panel_watts: number; utilities: { id: number; name: string }[]; panels: { id: number; label: string; watts: number }[] };

export const dollars = (cents: number, locale = "en-US") => (cents / 100).toLocaleString(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const kwh = (value: number, locale = "en-US") => `${Math.round(value).toLocaleString(locale)} kWh`;
export const sourceLabel = (source: string) => source === "google_solar" ? "Google roof data" : "Quick estimate";
export const proposalStatus: Record<SolarProposal["status"], string> = { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined" };
export const equipmentKinds: { value: SolarEquipment["kind"]; label: string }[] = [
  { value: "panel", label: "Panel" }, { value: "inverter", label: "Inverter" }, { value: "battery", label: "Battery" }, { value: "other", label: "Other" },
];
export const settingGroups: { key: string; title: string }[] = [
  { key: "sizing", title: "Sizing" }, { key: "price", title: "Price" }, { key: "bill", title: "Utility bill" },
  { key: "projection", title: "Savings over the years" }, { key: "finance", title: "Loan" }, { key: "environment", title: "Environment" },
];
