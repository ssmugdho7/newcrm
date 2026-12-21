export type TeamRow = {
  id: number; name: string; email: string | null; disabled: boolean; job_title: string | null; employment_type: "employee" | "contractor" | null;
  pay_type: "hourly" | "salary" | null; pay_rate_cents: number | null; minutes: number; estimated_gross_cents: number | null; has_record: boolean;
};
export type SecretField = "tax_id" | "bank_routing" | "bank_account";
export type EmployeeRecord = {
  revision: number; job_title: string | null; employment_type: "employee" | "contractor"; pay_type: "hourly" | "salary"; pay_rate_cents: number | null;
  start_date: string | null; end_date: string | null; phone: string | null; emergency_contact: string | null; address: string | null; bank_name: string | null; notes: string | null;
  tax_id: string | null; bank_routing: string | null; bank_account: string | null; reveals: { field: SecretField; by: string | null; at: string | null }[];
};
export type TeamMember = { id: number; name: string; email: string | null; role: "admin" | "staff"; disabled: boolean; record: EmployeeRecord | null };
export const secretLabels: Record<SecretField, string> = { tax_id: "SSN or tax ID", bank_routing: "Routing number", bank_account: "Account number" };
export const employmentLabels = { employee: "Employee (W-2)", contractor: "Contractor (1099)" } as const;
export const hours = (minutes: number) => (minutes / 60).toFixed(2);
export const day = (value: string | undefined) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
export type ActivityRow = { id: number; name: string; disabled: boolean; active_seconds: number; idle_count: number; days: number; last_seen_at: string | null };
export const activeTime = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
