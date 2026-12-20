export type CustomerFile = {
  id: number;
  name: string;
  size: number;
  link_url: string | null;
  uploaded_at: string;
  deleted_at: string | null;
  can_delete: boolean;
  account?: string;
  customer_visible?: boolean;
  customer_upload?: boolean;
  /** Contacts it is shared with one by one, and everyone who could be picked. Staff only. */
  shared_with?: number[];
  contacts?: { id: number; name: string }[];
};
export type CustomerFileState = { message?: string; saved?: boolean };
export type Account = { id: number; name: string };
export type FilesQuery = Record<string, string | string[] | undefined>;

export function fileId(value: unknown) {
  const text = String(value ?? "");
  if (!/^\d{1,16}$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function filePage(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value)) return 1;
  return Math.max(1, Number(value));
}

