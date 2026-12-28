import "server-only";
import { crmApi } from "./api";

/** Google sign-in shows only when it was set up on the Add-ons page. Laravel does the rest (/auth/google/start). */
export const googleClientId = () => crmApi<{ data: { client_id: string | null } }>("/public/google-sign-in", { authenticated: false })
  .then((response) => response.data.client_id).catch(() => null);
