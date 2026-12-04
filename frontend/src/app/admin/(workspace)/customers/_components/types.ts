export type Account = {
  id: number;
  name: string;
  phone: string | null;
  billing_address: string | null;
  service_address: string | null;
  source_lead_id: number | null;
  contacts_count?: number;
};

export type Contact = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  title: string | null;
  portal_enabled: boolean;
};

export type Conversion = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  customer_id: number | null;
};
