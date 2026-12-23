/** What the "Send to email" window holds, as the API takes it. */
export function readMailForm(data: FormData) {
  const value = (name: string) => { const raw = data.get(name); return typeof raw === "string" ? raw.trim() : ""; };
  const listed = data.get("has_contacts") === "1";
  const contacts = data.getAll("contact_ids").map(Number).filter(Boolean);
  const cc = [...new Set(value("cc").split(/[\s,;]+/).filter(Boolean))];
  return {
    missing: listed && !contacts.length, contacts,
    body: { ...(listed ? { contact_ids: contacts } : {}), ...(cc.length ? { cc } : {}), message: value("message") || null, attach_pdf: data.get("attach_pdf") === "on" },
  };
}
