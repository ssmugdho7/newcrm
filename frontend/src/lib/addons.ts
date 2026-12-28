export type AddonField = {
  key: string;
  label: string;
  type: "text" | "textarea" | "url" | "select";
  required: boolean;
  max_length?: number;
  options?: Record<string, string>;
};

export type Addon = {
  key: string;
  name: string;
  description: string;
  href: string | null;
  installed: boolean;
  dependency_only: boolean;
  requires: { key: string; name: string; installed: boolean }[];
  used_by: string[];
  provider: { origin: string | null; configured: boolean; username: string | null } | null;
  fields: AddonField[];
  settings: Record<string, string | null>;
};

export type QuickResources = {
  title: string;
  description: string | null;
  link_label: string | null;
  link_url: string | null;
  secondary_label: string | null;
  secondary_url: string | null;
};

/** A module behind a code: off for everyone until the administrator who holds the code types it. */
export type ModuleLock = { key: "assistant" | "voice"; open: boolean };
export type ModuleLocks = { data: ModuleLock[]; meta: { may_change: boolean } };
