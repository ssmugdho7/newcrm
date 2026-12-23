import type { PortalPermission } from "@/lib/crm";
import type { CustomerRow } from "@/lib/customer-list";

export type Account = CustomerRow;

export type Contact = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  title: string | null;
  portal_enabled: boolean;
  portal_permissions: PortalPermission[];
  locale?: "en" | "es";
  last_login_at?: string | null;
  primary?: boolean;
};

export type Conversion = {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  customer_id: number | null;
  website: string | null; title: string | null;
  /** How many notes the lead has. */
  notes: number;
  /** The lead's own fields that hold something, and the fields of a customer or contact they can go to. */
  fields: { id: number; name: string; value: string }[];
  targets: { id: number; record_type: "customer" | "contact"; name: string }[];
};
