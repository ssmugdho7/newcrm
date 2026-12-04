export type HostingConnection = {
  origin: string | null;
  connected: boolean;
  username: string | null;
  stored_connection: boolean;
};

export type HostingDomain = { name: string; type: string };

export type Mailbox = {
  address: string;
  usage: string | null;
  quota_mb: number | null;
  quota: string | null;
};

export type Forwarder = {
  address: string;
  destination: string;
  editable: boolean;
};

export type HostingActionState = {
  saved?: boolean;
  message?: string;
};
