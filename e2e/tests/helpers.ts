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

/** Holds back the answers to some requests until they are let through. */
export async function hold(page: Page, url: RegExp) {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  const waiting: string[] = [];
  const handler = async (route: Route) => { waiting.push(route.request().url()); await opened; await route.continue().catch(() => undefined); };
  await page.route(url, handler);
  return { waiting, async release() { open(); await page.unroute(url, handler); } };
}
