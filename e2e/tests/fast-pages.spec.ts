import { expect, test, type Page, type Route } from "@playwright/test";
import { accounts, signIn, watchForCrashes } from "./helpers";

/** Holds back the answers to some requests until they are let through. */
async function hold(page: Page, url: RegExp) {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  const waiting: string[] = [];
  const handler = async (route: Route) => { waiting.push(route.request().url()); await opened; await route.continue().catch(() => undefined); };
  await page.route(url, handler);
  return { waiting, async release() { open(); await page.unroute(url, handler); } };
}
const menu = (page: Page, name: string) => page.locator(`nav a[href="/admin/${name}"]`).first();
const start = async (page: Page) => { await signIn(page, "staff", accounts.admin); await expect(page.getByRole("heading", { level: 1, name: /^Welcome, / })).toBeVisible(); };

test("a press in the menu shows the shape of the page at once, and the page follows", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await start(page);
  const customers = await hold(page, /\/api\/v1\/customers\?/);
  await menu(page, "customers").click();
  const shape = page.locator("[data-page-waiting]");
  await expect(shape).toBeVisible();
  await expect(shape).toContainText("Customers");
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await expect(menu(page, "customers")).toHaveAttribute("aria-current", "page");
  await customers.release();
  await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Morgan Household (Demo)" }).first()).toBeVisible();
  await expect(shape).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a page that was open before is there at once, and what changed since follows", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await start(page);
  await menu(page, "customers").click();
  const row = page.getByRole("link", { name: "Morgan Household (Demo)" }).first();
  await expect(row).toBeVisible();
  await menu(page, "projects").click();
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  const customers = await hold(page, /\/api\/v1\/customers\?/);
  await menu(page, "customers").click();
  // The answer is still held back.
  await expect(row).toBeVisible();
  await expect(page.locator(".page-progress[data-turning]")).toHaveCount(1);
  await expect.poll(() => customers.waiting.length).toBeGreaterThan(0);
  await page.route(/\/api\/v1\/customers\?/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replaceAll("Morgan Household (Demo)", "Morgan Household (Renamed)") });
  });
  await page.reload();
  await expect(page.getByRole("link", { name: "Morgan Household (Renamed)" }).first()).toBeVisible();
  await customers.release();
  await crashes.assertHealthy();
});

test("the lower part of a record follows its upper part, and a problem there stays there", async ({ page }) => {
  await start(page);
  await menu(page, "customers").click();
  const fields = await hold(page, /\/api\/v1\/custom-field-values\?/);
  await page.getByRole("link", { name: "Morgan Household (Demo)" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Morgan Household (Demo)" })).toBeVisible();
  await expect(page.locator("[data-part-waiting]")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Account details" })).toHaveCount(0);
  await fields.release();
  await expect(page.getByRole("heading", { name: "Account details" })).toBeVisible();
  await expect(page.locator("[data-part-waiting]")).toHaveCount(0);

  const broken = /\/api\/v1\/customers\/\d+\/statement/;
  await page.route(broken, (route) => route.fulfill({ status: 500, json: { message: "Server Error" } }));
  const tabs = page.getByRole("navigation", { name: "Customer pages" });
  await tabs.getByRole("link", { name: "Statement" }).click();
  await expect(page.getByText("This part could not be loaded.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Morgan Household (Demo)" })).toBeVisible();
  await page.unroute(broken);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: /statement/i }).first()).toBeVisible();
  await expect(page.getByText("This part could not be loaded.")).toHaveCount(0);
});

test("a pressed tab of a record is marked before its rows are there", async ({ page }) => {
  await start(page);
  await menu(page, "projects").click();
  await page.getByRole("main").getByRole("link", { name: /Morgan Kitchen/ }).first().click();
  const tabs = page.getByRole("navigation", { name: "Project pages" });
  await expect(tabs.getByRole("link", { name: /^Overview/ })).toHaveAttribute("aria-current", "page");
  const permits = await hold(page, /\/api\/v1\/projects\/\d+\/permits/);
  await tabs.getByRole("link", { name: /^Permits/ }).click();
  await expect(tabs.getByRole("link", { name: /^Permits/ })).toHaveAttribute("aria-current", "page");
  await permits.release();
  await expect(page).toHaveURL(/tab=permits/);
  await expect(page.getByRole("heading", { name: "Permits" })).toBeVisible();
});

test("going back shows the list where it was scrolled to", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await start(page);
  await page.goto("/admin/customers");
  const row = page.getByRole("link", { name: "Morgan Household (Demo)" }).first();
  await row.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy({ top: 60, behavior: "instant" }));
  const at = await page.evaluate(() => scrollY);
  expect(at).toBeGreaterThan(100);
  await row.click();
  await expect(page.getByRole("heading", { level: 1, name: "Morgan Household (Demo)" })).toBeVisible();
  await page.goBack();
  await expect(row).toBeVisible();
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBeGreaterThan(at - 80);
});
