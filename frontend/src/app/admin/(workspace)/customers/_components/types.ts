import type { PortalPermission } from "@/lib/crm";

export type Account = {
  id: number;
  name: string;
  phone: string | null;
  billing_address: string | null;
  service_address: string | null;
  source_lead_id: number | null;
  contacts_count?: number;
  groups?: { id: number; name: string }[];
  managers?: { id: number; name: string }[];
};

export type Contact = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  title: string | null;
  portal_enabled: boolean;
  portal_permissions: PortalPermission[];
  locale?: "en" | "es";
};

export type Conversion = {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  customer_id: number | null;
};
