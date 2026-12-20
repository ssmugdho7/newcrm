export type StaffLink = {
  id: number; title: string; url: string | null; group: string | null; phone: string | null; email: string | null;
  notes: string | null; tags: string[]; is_private: boolean; added_by: string | null; is_mine: boolean; can_edit: boolean;
};
export type StaffLinkList = { data: StaffLink[]; meta: { groups: string[] } };
export type StaffLinkState = { saved?: boolean; message?: string; stamp?: number; values?: Record<string, string> };
