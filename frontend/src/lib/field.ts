export type FieldPhoto = { id: number; caption: string | null; taken_at: string | null; task: { id: number; name: string } | null; customer_visible?: boolean; uploaded_by?: string | null; uploaded_by_id?: number; size?: number };
export type Signoff = { id: number; signed_name: string; signer_role: "staff" | "customer"; notes: string | null; signature: string; signed_at: string | null; task: { id: number; name: string } | null; signer_ip?: string | null };
export type FieldRecords = { photos: FieldPhoto[]; signoffs: Signoff[]; tasks: { id: number; name: string }[] };
export const photoSrc = (area: "staff" | "portal", project: number, photo: number) => `/project-photo/${area}/${project}/${photo}`;
export type ProjectFile = { id: number; name: string; size: number; link_url: string | null; shared_contacts: number; uploaded_at: string | null; customer_visible: boolean; customer_upload: boolean; this_project: boolean };
/** The gallery loads small copies; opening a photo loads the original. */
export const photoThumbSrc = (area: "staff" | "portal", project: number, photo: number) => `${photoSrc(area, project, photo)}?size=thumb`;
