export type IntegrationField = {
  key: string; label: string; help: string; secret: boolean; required: boolean; type: "text" | "tel" | "select";
  options: Record<string, string> | null; set: boolean; source: "crm" | "server" | null; value: string | null;
};

/** An outside service the CRM can use. Secret values never come back from the API: only whether one is saved. */
export type Integration = {
  key: string; name: string; summary: string; benefits: string[]; off: string; cost: string; next: string;
  console: { label: string; url: string }; page: { label: string; href: string } | null;
  status: "connected" | "incomplete" | "off"; saved_in_crm: boolean;
  fields: IntegrationField[]; extra: Record<string, string>; updated_at: string | null; updated_by: string | null;
  last_check: { ok: boolean; message: string; checked_at: string; failing_since: string | null } | null;
};

export type IntegrationList = { data: Integration[]; meta: { jobs_running: boolean; email_ready: boolean } };

export const integrationStatus: Record<Integration["status"], { label: string; tone: string }> = {
  connected: { label: "Connected", tone: "pill-won" },
  incomplete: { label: "Some keys missing", tone: "pill-qualified" },
  off: { label: "Not connected", tone: "" },
};

export const extraLabels: Record<string, string> = {
  webhook_url: "Webhook address to paste in the service",
  redirect_uri: "Redirect address to add in Google",
  voice_url: "Voice address (Twilio number, A call comes in)",
  sms_url: "Messaging address (Twilio number, A message comes in)",
};

/** Plain words for the optional modules: what installing gives, and what uninstalling changes. */
export const moduleCopy: Record<string, { gain: string[]; off: string }> = {
  "quick-resources": {
    gain: ["A Resources page in the staff sidebar", "A short introduction and up to two links, such as the team handbook or price sheet"],
    off: "The page and its sidebar link disappear. The text and links are kept for when you install it again.",
  },
  "workspace-notice": {
    gain: ["A message at the top of every staff member's overview", "Choose its style: information, success or attention"],
    off: "The message stops showing. Its text is kept.",
  },
  "customer-signup": {
    gain: ["A \"Create an account\" link on the customer sign-in page", "New customers sign themselves up, with their phone and address, and can use the portal straight away", "A welcome email to them and a bell notice to administrators for each new sign-up"],
    off: "The sign-up page closes and the link disappears. Accounts already created keep working.",
  },
  "bluehost-mail": {
    gain: ["A Hosting page to manage email boxes, forwarders and domains on Bluehost", "No need to sign in to cPanel for everyday email changes"],
    off: "The Hosting page disappears. Mailboxes and forwarding keep working on Bluehost.",
  },
  "bluehost-connection": {
    gain: ["The connection to cPanel that the Bluehost mail tools use"],
    off: "Only possible once the Bluehost mail tools are uninstalled.",
  },
};
