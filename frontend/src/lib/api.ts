import "server-only";
import { cookies, headers as requestHeaders } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { can, portalCan, type Area, type Permission, type PortalPermission, type User } from "./crm";
import type { Locale, T } from "./i18n";
import { translatorFor } from "./i18n-dictionary";

export const sessionCookie = "smart_choice_session";
/** Holds an administrator's own session while they look at the portal as a contact (lib/session.ts). */
export const visitCookie = "smart_choice_visit";
export const sessionSeconds = 8 * 60 * 60;

export class ApiError extends Error {
  /** `reason` is what the API said about a 409: why this can't be done right now. */
  constructor(public status: number, public fields: Record<string, string[]> = {}, public reason = "") {
    super("CRM API request failed");
  }
}

/**
 * Forwards the visitor's IP to the API with the shared proxy secret, so the API's sign-in and
 * password rate limits count each visitor separately instead of everyone as this server.
 * Netlify sets x-nf-client-connection-ip itself; visitors cannot choose it.
 */
export async function forwardClientIp(headers: Headers) {
  const secret = process.env.CRM_PROXY_SECRET;
  if (!secret) return;
  const source = process.env.CRM_CLIENT_IP_HEADER || "x-nf-client-connection-ip";
  let ip: string | undefined;
  try {
    ip = (await requestHeaders()).get(source)?.split(",")[0]?.trim();
  } catch {
    return; // Outside a request (build time): nothing to forward.
  }
  if (!ip || ip.length > 45 || !/^[0-9a-fA-F:.]+$/.test(ip)) return;
  headers.set("X-CRM-Proxy-Secret", secret);
  headers.set("X-CRM-Client-IP", ip);
}

export async function crmApi<T>(path: string, options: { method?: string; body?: unknown; authenticated?: boolean; timeoutMs?: number } = {}): Promise<T> {
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) throw new ApiError(503);
  const headers = new Headers({ Accept: "application/json" });
  if (options.authenticated !== false) {
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) throw new ApiError(401);
    headers.set("Authorization", `Bearer ${token}`);
  }
  const body = options.body instanceof FormData
    ? options.body
    : options.body === undefined ? undefined : JSON.stringify(options.body);
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  await forwardClientIp(headers);

  const method = options.method ?? "GET";
  const ask = () => fetch(new URL(`/api/v1${path}`, origin), {
    method,
    body,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
  }).catch((error: unknown) => {
    // Whoever waited this long already is not sent back to the end of the line.
    if (error instanceof Error && error.name === "TimeoutError") throw new ApiError(503);
    return null;
  });
  let response = await ask();
  // The server was busy or in the middle of an update. Reading can be asked once more; a change could be made twice.
  if (method === "GET" && (!response || [502, 503, 504].includes(response.status))) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    response = await ask();
  }
  if (!response) throw new ApiError(503);
  if (!response.ok) {
    const details = [409, 422].includes(response.status) ? await response.json().catch(() => ({})) : {};
    throw new ApiError(response.status, details.errors, response.status === 409 && typeof details.message === "string" ? details.message : "");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const currentUser = cache(async () => {
  try {
    return (await crmApi<{ data: User }>("/auth/me")).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

/** The signed-in person's language (their profile setting), English when signed out. */
export async function currentLocale(): Promise<Locale> {
  const user = await currentUser();
  return user?.locale === "es" ? "es" : "en";
}

/** A page title in the signed-in person's language: `export const generateMetadata = translatedTitle("Files")`. */
export function translatedTitle(title: string) {
  return async () => ({ title: (await getT())(title) });
}

/** Translator for the signed-in person's language, for server components and actions. */
export const getT = cache(async (): Promise<T> => translatorFor(await currentLocale()));

export async function requireUser(area: Area) {
  const user = await currentUser();
  // The look at the portal is over, by time or by going to a staff page: back to their own session.
  if ((!user || (area === "staff" && user.portal_visit)) && (await cookies()).has(visitCookie)) redirect("/portal-visit/end");
  if (!user) redirect(area === "staff" ? "/admin/sign-in" : "/sign-in");
  if (area === "staff" && user.role === "customer") redirect("/portal");
  if (area === "customer" && user.role !== "customer") redirect("/admin");
  return user;
}

/** Staff page or action guard for one feature grant. The API enforces the same rule. */
export async function requirePermission(permission: Permission) {
  const user = await requireUser("staff");
  if (!can(user, permission)) redirect(`/admin?denied=${encodeURIComponent(permission)}`);
  return user;
}

export async function requireAdmin() {
  const user = await requireUser("staff");
  if (user.role !== "admin") redirect("/admin?denied=admin");
  return user;
}

/** Customer page guard: the contact needs at least one of these portal rights. The API enforces the same rule. */
export async function requirePortal(...rights: PortalPermission[]) {
  const user = await requireUser("customer");
  if (!rights.some((right) => portalCan(user, right))) redirect(`/portal?unavailable=${rights[0]}`);
  return user;
}
