import { expect, type Page } from "@playwright/test";

// Synthetic demo accounts from backend/database/seeders/LocalDemoSeeder.php. Never real users.
export const demoPassword = process.env.E2E_PASSWORD ?? "SmartChoice-demo-2026!";
export const accounts = {
  admin: "admin@smartchoice.test",
  staff: "staff@smartchoice.test",
  customer: "customer@smartchoice.test",
  siteContact: "site@smartchoice.test",
} as const;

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

/** Fails on uncaught page errors and on the shared error boundary. */
export function watchForCrashes(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return {
    async assertHealthy() {
      await expect(page.getByText("Workspace unavailable")).toHaveCount(0);
      expect(errors, "uncaught browser errors").toEqual([]);
    },
  };
}

export async function assertNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(1);
}
