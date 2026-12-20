import "server-only";
import { crmApi } from "./api";

export type CustomerSignupSettings = { enabled: boolean; intro: string | null };

/** Whether customers may create their own account (the Customer sign-up add-on). Closed when the API can't say. */
export async function customerSignup(): Promise<CustomerSignupSettings> {
  return crmApi<{ data: CustomerSignupSettings }>("/public/customer-signup", { authenticated: false })
    .then((response) => response.data).catch(() => ({ enabled: false, intro: null }));
}
