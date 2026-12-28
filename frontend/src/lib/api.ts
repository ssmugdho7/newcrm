import "server-only";
import { cache, isSaving, revalidatePath } from "@/platform/cache";
import { cookies } from "@/platform/cookies";
import { redirect } from "@/platform/navigation";
import { can, portalCan, type Area, type Permission, type PortalPermission, type User } from "./crm";
import { english, type Locale, type T } from "./i18n";
import { startingAnswer } from "./start";

/**
 * The session itself is in a cookie that scripts can't read: Laravel sets it at sign-in and reads it on every call
 * (backend/app/Http/Middleware/BrowserSession.php). These two only say that there is one, so a signed-out visitor's page
 * doesn't ask in vain.
 */
export const signedInCookie = "smart_choice_signed_in";
/** An administrator looks at the portal as a contact, and their own session waits. */
export const visitingCookie = "smart_choice_visiting";

export class ApiError extends Error {
  /** `reason` is what the API said about a 409: why this can't be done right now. */
  constructor(public status: number, public fields: Record<string, string[]> = {}, public reason = "") {
    super("CRM API request failed");
  }
}

export async function crmApi<T>(path: string, options: { method?: string; body?: unknown; authenticated?: boolean; timeoutMs?: number } = {}): Promise<T> {
  // Laravel takes the session cookie only together with this header, which other sites cannot send.
  const headers = new Headers({ Accept: "application/json", "X-CRM-Browser": options.authenticated === false ? "guest" : "session" });
  if (options.authenticated !== false && !(await cookies()).has(signedInCookie)) throw new ApiError(401);
  const body = options.body instanceof FormData
    ? options.body
    : options.body === undefined ? undefined : JSON.stringify(options.body);
  if (typeof body === "string") headers.set("Content-Type", "application/json");

  const method = options.method ?? "GET";
  const known = method === "GET" ? startingAnswer(path) : undefined;
  if (known !== undefined) return known as T;
  const ask = () => fetch(`/api/v1${path}`, {
    method,
    body,
    headers,
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
    // A small change still arrives when the page is closed right after it. Browsers allow this for 64 KB at a time.
    keepalive: method !== "GET" && (body === undefined || (typeof body === "string" && body.length < 8_000)),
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
    if (response.status === 401 && options.authenticated !== false) {
      // Their session is over. After a save the page is read again, and that leads to the sign-in.
      lastUser = null;
      if (isSaving()) revalidatePath("/");
    }
    const details = [409, 422].includes(response.status) ? await response.json().catch(() => ({})) : {};
    throw new ApiError(response.status, details.errors, response.status === 409 && typeof details.message === "string" ? details.message : "");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const askWho = cache(async () => {
  try {
    return (lastUser = (await crmApi<{ data: User }>("/auth/me")).data);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
    return (lastUser = null);
  }
}, 20);

/** Who was signed in at the last answer. */
let lastUser: User | null = null;

/**
 * Who is signed in. A save doesn't ask first: it leaves at once, so it also arrives when somebody ticks a task and is
 * already on their way to the next page. Laravel checks who they are and what they may do with every call.
 */
const currentUser = async () => isSaving() && lastUser && (await cookies()).has(signedInCookie) ? lastUser : askWho();

/** The signed-in person's language (their profile setting), English when signed out. */
export async function currentLocale(): Promise<Locale> {
  const user = await currentUser();
  return user?.locale === "es" ? "es" : "en";
}

/** A page title in the signed-in person's language: `export const generateMetadata = translatedTitle("Files")`. */
export function translatedTitle(title: string) {
  return async () => ({ title: (await getT())(title) });
}

/** Translator for a language. All the Spanish wording is a large file, so it only comes when somebody reads Spanish. */
export const translatorFor = async (locale: Locale): Promise<T> => locale === "es" ? (await import("./i18n-dictionary")).inSpanish : english;

/** Translator for the signed-in person's language, for pages and actions. */
export const getT = cache(async (): Promise<T> => translatorFor(await currentLocale()));

export async function requireUser(area: Area) {
  const user = await currentUser();
  // The look at the portal is over, by time or by going to a staff page: back to their own session.
  if ((!user || (area === "staff" && user.portal_visit)) && (await cookies()).has(visitingCookie)) redirect("/portal-visit/end");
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
