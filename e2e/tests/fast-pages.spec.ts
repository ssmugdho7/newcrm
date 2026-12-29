import { expect, test, type Page } from "@playwright/test";
import { accounts, addressesOf, answer, hold, signIn, watchForCrashes } from "./helpers";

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
  await answer(page, /\/api\/v1\/customers\?/, 200, (body) => JSON.parse(JSON.stringify(body).replaceAll("Morgan Household (Demo)", "Morgan Household (Renamed)")));
  await page.reload();
  await expect(page.getByRole("link", { name: "Morgan Household (Renamed)" }).first()).toBeVisible();
  await customers.release();
  await crashes.assertHealthy();
});

test("the lower part of a record follows its upper part, and a problem there stays there", async ({ page }) => {
  await start(page);
  await menu(page, "customers").click();
  const fields = await hold(page, /\/api\/v1\/custom-field-values\?/, true);
  await page.getByRole("link", { name: "Morgan Household (Demo)" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Morgan Household (Demo)" })).toBeVisible();
  await expect(page.locator("[data-part-waiting]")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Account details" })).toHaveCount(0);
  await fields.release();
  await expect(page.getByRole("heading", { name: "Account details" })).toBeVisible();
  await expect(page.locator("[data-part-waiting]")).toHaveCount(0);

  const broken = /\/api\/v1\/customers\/\d+\/statement/;
  const repair = await answer(page, broken, 500, () => ({ message: "Server Error" }));
  const tabs = page.getByRole("navigation", { name: "Customer pages" });
  await tabs.getByRole("link", { name: "Statement" }).click();
  await expect(page.getByText("This part could not be loaded.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Morgan Household (Demo)" })).toBeVisible();
  await repair();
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

/** What the page asks the API for: one entry for each request, with the addresses in it. */
function listen(page: Page) {
  const requests: string[][] = [];
  page.on("request", (request) => { if (/\/api\/v1\//.test(request.url()) && !/staff-activity|page-reads/.test(request.url())) requests.push(addressesOf(request.url()).map((url) => `${request.method()} ${url.slice(url.indexOf("/api/v1") + 7)}`)); });
  return requests;
}
const quiet = (page: Page) => page.waitForLoadState("networkidle");

test("a page asks the server once, for everything it needs", async ({ page }) => {
  await start(page);
  await quiet(page);
  const requests = listen(page);
  await menu(page, "customers").click();
  await expect(page.getByRole("link", { name: "Morgan Household (Demo)" }).first()).toBeVisible();
  await quiet(page);
  expect(requests).toHaveLength(1);
  expect(requests[0].length).toBeGreaterThan(3);
  expect(requests[0].some((path) => path.startsWith("GET /customers?"))).toBe(true);
});

test("a page that was opened before comes with its answers", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await start(page);
  const learned = page.waitForResponse(/\/api\/v1\/page-reads$/);
  await page.goto("/admin/leads");
  await learned;
  const requests = listen(page);
  await page.goto("/admin/leads");
  await expect(page.getByRole("heading", { level: 1, name: "Leads" })).toBeVisible();
  await quiet(page);
  expect(requests).toEqual([]);
  // It says nothing new, so nothing is told again either.
  const told: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/page-reads")) told.push(request.url()); });
  await page.waitForTimeout(2000);
  expect(told).toEqual([]);
  // Going on from there asks the server again.
  await menu(page, "customers").click();
  await expect(page.getByRole("link", { name: "Morgan Household (Demo)" }).first()).toBeVisible();
  expect(requests.flat().some((path) => path.startsWith("GET /customers?"))).toBe(true);
  await crashes.assertHealthy();
});

test("what was saved is on the screen with the answer to the save", async ({ page }) => {
  await start(page);
  await page.goto("/admin/todos");
  await quiet(page);
  const requests = listen(page);
  const add = async (text: string) => {
    await page.getByLabel("What needs doing?").fill(text);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("main").getByText(text)).toBeVisible();
  };
  await add(`Order the shingles ${Date.now()}`);
  await quiet(page);
  await add(`Call the supplier ${Date.now()}`);
  await quiet(page);
  expect(requests.flat()).toEqual(["POST /todos", "POST /todos"]);
});

test("without the combined request every part is asked for on its own", async ({ page }) => {
  const crashes = watchForCrashes(page);
  // As when the web server's firewall takes offence at one of the addresses.
  await page.route(/\/api\/v1\/together\?/, (route) => route.fulfill({ status: 406, body: "Not acceptable" }));
  await start(page);
  await menu(page, "customers").click();
  await expect(page.getByRole("link", { name: "Morgan Household (Demo)" }).first()).toBeVisible();
  await page.goto("/admin/todos");
  const text = `Measure the roof ${Date.now()}`;
  await page.getByLabel("What needs doing?").fill(text);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("main").getByText(text)).toBeVisible();
  await crashes.assertHealthy();
});

test("a save that comes with old answers from a second change is not believed", async ({ page }) => {
  await start(page);
  await page.goto("/admin/todos");
  const text = `Sweep the yard ${Date.now()}`;
  await page.getByLabel("What needs doing?").fill(text);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const item = page.getByRole("main").getByText(text);
  await expect(item).toBeVisible();
  // Two quick changes one after the other: the screen ends with both of them.
  const boxes = page.getByRole("main").getByRole("checkbox");
  const before = await boxes.count();
  await boxes.nth(0).click();
  await boxes.nth(0).click();
  await quiet(page);
  await page.reload();
  await expect(item).toBeVisible();
  expect(await page.getByRole("main").getByRole("checkbox").count()).toBe(before);
});

for (const [when, slow] of [["at once", false], ["when its placeholder is already there", true]] as const) test(`somebody whose session is over is led to the sign-in, ${when}`, async ({ page, context }) => {
  await start(page);
  await context.clearCookies({ name: "smart_choice_session" });
  const customers = slow ? await hold(page, /\/api\/v1\/customers\?/) : null;
  await menu(page, "customers").click();
  if (customers) {
    await expect(page.locator("[data-page-waiting]")).toBeVisible();
    await customers.release();
  }
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/sign-in/);
});
