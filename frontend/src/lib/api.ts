import "server-only";
import { cache, doubts, forget, isSaving, revalidatePath } from "@/platform/cache";
import { cookies } from "@/platform/cookies";
import { redirect } from "@/platform/navigation";
import { can, portalCan, type Area, type Permission, type PortalPermission, type User } from "./crm";
import { english, type Locale, type T } from "./i18n";
import { brought, change, get, isForAll, noteRead, noteRefused } from "./reads";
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

type Ask = { method?: string; body?: unknown; authenticated?: boolean; timeoutMs?: number };

/** Several parts of a page read the same thing: it is asked for once. Everybody gets a copy of their own. Forgotten when a page is opened or something is saved. */
const read = cache(async (path: string, authenticated?: boolean, timeoutMs?: number) => {
  // It came with the page, or with what was saved just now.
  let known = startingAnswer(path);
  if (known === undefined) known = brought(path);
  if (known !== undefined) return JSON.stringify(known);
  const response = await ask(path, { authenticated, timeoutMs });
  return response.status === 204 ? "" : response.text();
});
function readFor(path: string, authenticated?: boolean, timeoutMs?: number) {
  if (authenticated !== false || isForAll(path)) noteRead(path);
  return read(path, isForAll(path) ? false : authenticated, timeoutMs);
}

/** Asks now for what parts further down the page will read, so they don't wait for one another. Only what this person may see. */
export function early(...paths: (string | false | null | undefined)[]) {
  for (const path of paths) if (path) readFor(path).catch(() => undefined);
}

export async function crmApi<T>(path: string, options: Ask = {}): Promise<T> {
  if ((options.method ?? "GET") === "GET" && options.body === undefined) {
    const text = await readFor(path, options.authenticated, options.timeoutMs);
    return (text ? JSON.parse(text) : undefined) as T;
  }
  const response = await ask(path, options);
  // What was read before may be different now.
  forget();
  return response.status === 204 ? (undefined as T) : response.json();
}

async function ask(path: string, options: Ask): Promise<Response> {
  // Laravel takes the session cookie only together with this header, which other sites cannot send.
  const signedIn = (await cookies()).has(signedInCookie);
  if (options.authenticated !== false && !signedIn) throw new ApiError(401);
  const withOthers = options.authenticated !== false || (signedIn && isForAll(path));
  const headers = new Headers({ Accept: "application/json", "X-CRM-Browser": withOthers ? "session" : "guest" });
  const body = options.body instanceof FormData
    ? options.body
    : options.body === undefined ? undefined : JSON.stringify(options.body);
  if (typeof body === "string") headers.set("Content-Type", "application/json");

  const method = options.method ?? "GET";
  const send = (to = path, more: Record<string, string> = {}) => fetch(`/api/v1${to}`, {
    method,
    body,
    headers: { ...Object.fromEntries(headers), ...more },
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
  // Reads that start together travel in one request, and a save brings along what the page reads again (lib/reads.ts).
  const once = () => method !== "GET" ? change((more) => send(path, more)) : withOthers && !options.timeoutMs ? get(path, send) : send();
  let response = await once();
  // The server was busy or in the middle of an update. Reading can be asked once more; a change could be made twice.
  if (method === "GET" && (!response || [502, 503, 504].includes(response.status))) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    response = await once();
  }
  if (!response) throw new ApiError(503);
  if (!response.ok) {
    if (method === "GET") noteRefused(path);
    if ([401, 403].includes(response.status) && options.authenticated !== false && path !== "/auth/me") {
      // Their session is over, or a right is gone. Pages find out who they are and try again.
      if (response.status === 401 || method === "GET") lastUser = null;
      if (method === "GET") doubts.times++;
      // After a save the page is read again, and that leads to the sign-in.
      else if (response.status === 401 && isSaving()) revalidatePath("/");
    }
    const details = [409, 422].includes(response.status) ? await response.json().catch(() => ({})) : {};
    throw new ApiError(response.status, details.errors, response.status === 409 && typeof details.message === "string" ? details.message : "");
  }
  // They changed their own name, language or sign-in.
  if (method !== "GET" && path.startsWith("/auth/")) lastUser = null;
  return response;
}

/** Who was signed in at the last answer, and when it was asked. */
let lastUser: User | null = null;
let lastAsked = 0;
/** The answer that was compared with the one before: every part of a page asks, the page is read again once. */
let compared: Promise<User | null> | null = null;

const askWho = cache(async () => {
  lastAsked = Date.now();
  try {
    return (lastUser = (await crmApi<{ data: User }>("/auth/me")).data);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
    return (lastUser = null);
  }
}, 20);

/**
 * Who is signed in. Known from before, a page doesn't wait for the answer: it is asked for along with the page's own data,
 * and when something about the person is different by then, the page is read again. A save doesn't ask at all and leaves at
 * once, so it also arrives when somebody ticks a task and is already on their way to the next page. Laravel checks who
 * they are and what they may do with every call.
 */
async function currentUser(): Promise<User | null> {
  const known = (await cookies()).has(signedInCookie) ? lastUser : null;
  if (!known || Date.now() - lastAsked > 15 * 60_000) return askWho();
  if (isSaving()) return known;
  const answer = askWho();
  if (answer !== compared) {
    compared = answer;
    answer.then((now) => { if (JSON.stringify(now) !== JSON.stringify(known)) dispatchEvent(new Event("crm:person")); }, () => undefined);
  }
  return known;
}

/** The person, if they may come in here. A no is only given after asking. */
async function whoMay(may: (user: User) => boolean): Promise<{ user: User | null; ok: boolean }> {
  let user = await currentUser();
  if (user && !may(user)) user = await askWho();
  return { user, ok: user !== null && may(user) };
}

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
  const { user, ok } = await whoMay((person) => (area === "staff" ? !person.portal_visit && person.role !== "customer" : person.role === "customer"));
  if (user && ok) return user;
  // The look at the portal is over, by time or by going to a staff page: back to their own session.
  if ((!user || (area === "staff" && user.portal_visit)) && (await cookies()).has(visitingCookie)) redirect("/portal-visit/end");
  if (!user) redirect(area === "staff" ? "/admin/sign-in" : "/sign-in");
  if (area === "staff" && user.role === "customer") redirect("/portal");
  if (area === "customer" && user.role !== "customer") redirect("/admin");
  return user;
}

/** Staff page or action guard for one feature grant. The API enforces the same rule. */
export async function requirePermission(permission: Permission) {
  await requireUser("staff");
  const { user, ok } = await whoMay((person) => can(person, permission));
  if (!user || !ok) redirect(`/admin?denied=${encodeURIComponent(permission)}`);
  return user;
}

export async function requireAdmin() {
  await requireUser("staff");
  const { user, ok } = await whoMay((person) => person.role === "admin");
  if (!user || !ok) redirect("/admin?denied=admin");
  return user;
}

/** Customer page guard: the contact needs at least one of these portal rights. The API enforces the same rule. */
export async function requirePortal(...rights: PortalPermission[]) {
  await requireUser("customer");
  const { user, ok } = await whoMay((person) => rights.some((right) => portalCan(person, right)));
  if (!user || !ok) redirect(`/portal?unavailable=${rights[0]}`);
  return user;
}
