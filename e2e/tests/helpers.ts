import { createHmac } from "node:crypto";
import { expect, type Page, type Route } from "@playwright/test";

// Synthetic demo accounts from backend/database/seeders/LocalDemoSeeder.php. Never real users.
export const demoPassword = process.env.E2E_PASSWORD ?? "SmartChoice-demo-2026!";
export const accounts = {
  admin: "admin@smartchoice.test",
  staff: "staff@smartchoice.test",
  customer: "customer@smartchoice.test",
  siteContact: "site@smartchoice.test",
  twoStep: "secure@smartchoice.test",
  bookkeeper: "books@smartchoice.test",
} as const;

/** Demo-only authenticator secret seeded for accounts.twoStep (base32). */
export const demoTotpSecret = "JBSWY3DPEHPK3PXP";

/** The current RFC 6238 code (SHA-1, 6 digits, 30 s) for a base32 secret, as an authenticator app shows it. */
export function totp(secret: string, time = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const offset = hash[19] & 0x0f;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/**
 * Signs in through the real form. The selectors use the form field names
 * (`email`, `password`) and the submit button, which are a stable contract
 * for redesigns: keep those names when restyling the sign-in pages.
 */
export async function signIn(page: Page, area: "staff" | "customer", email: string, password = demoPassword) {
  await page.goto(area === "staff" ? "/admin/sign-in" : "/sign-in");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
}

/** Fails on uncaught page errors, Content-Security-Policy violations and the shared error boundary. */
export function watchForCrashes(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy/i.test(message.text())) errors.push(message.text());
  });
  return {
    async assertHealthy() {
      await expect(page.getByRole("heading", { name: /^(This page did not load|The CRM was updated)$/ })).toHaveCount(0);
      expect(errors, "uncaught browser errors").toEqual([]);
    },
  };
}

export async function assertNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(1);
}

/** The addresses behind a request of the API. Reads that start together travel in one: GET /together?r[]=…&r[]=… (frontend/src/lib/reads.ts). */
export function addressesOf(url: string): string[] {
  const { origin, pathname, searchParams } = new URL(url);
  return pathname === "/api/v1/together" ? searchParams.getAll("r[]").map((path) => `${origin}/api/v1${path}`) : [url];
}

/**
 * Holds back the answers to some requests until they are let through. `apart`: the server says that this one has to be asked
 * for on its own, as it does with files, so the others don't wait for it.
 */
export async function hold(page: Page, url: RegExp, apart = false) {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  const waiting: string[] = [];
  const concerned = (address: URL) => addressesOf(address.href).some((path) => url.test(path));
  const handler = async (route: Route) => {
    if (apart && route.request().url().includes("/together?")) {
      const paths = addressesOf(route.request().url());
      const response = await route.fetch();
      const { r } = await response.json() as { r: object[] };
      return route.fulfill({ response, json: { r: r.map((part, number) => (url.test(paths[number]) ? { s: 0, t: 0, b: null } : part)) } });
    }
    waiting.push(route.request().url());
    await opened;
    await route.continue().catch(() => undefined);
  };
  await page.route(concerned, handler);
  return { waiting, async release() { open(); await page.unroute(concerned, handler); } };
}

/** Answers one address differently, also when the page asks for it together with others. */
export async function answer(page: Page, url: RegExp, status: number, change: (body: unknown) => unknown = (body) => body) {
  const concerned = (address: URL) => addressesOf(address.href).some((path) => url.test(path));
  const handler = async (route: Route) => {
    const response = await route.fetch();
    const paths = addressesOf(route.request().url());
    const body = await response.json();
    if (!route.request().url().includes("/together?")) return route.fulfill({ response, status, json: change(body) });
    for (const [number, part] of (body as { r: { s: number; b: unknown }[] }).r.entries()) if (url.test(paths[number])) { part.s = status; part.b = change(part.b); }
    return route.fulfill({ response, json: body });
  };
  await page.route(concerned, handler);
  return () => page.unroute(concerned, handler);
}
