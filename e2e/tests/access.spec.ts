import { expect, test } from "@playwright/test";
import { accounts, signIn, watchForCrashes } from "./helpers";

test.describe("signed-out visitors", () => {
  for (const [path, signInPath] of [["/admin", "/admin/sign-in"], ["/admin/leads", "/admin/sign-in"], ["/portal", "/sign-in"], ["/portal/files", "/sign-in"]]) {
    test(`${path} redirects to ${signInPath}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${signInPath}$`));
    });
  }

  test("wrong password shows an error and stays on sign-in", async ({ page }) => {
    await signIn(page, "staff", accounts.admin, "not-the-password");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
  });

  test("a customer cannot sign in to the staff workspace", async ({ page }) => {
    await signIn(page, "staff", accounts.customer);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
  });
});

test("staff members are kept out of administrator pages", async ({ page }) => {
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  for (const path of ["/admin/customers", "/admin/sales", "/admin/estimates", "/admin/payments", "/admin/addons", "/admin/appearance", "/admin/upload-types", "/admin/trash"]) {
    await page.goto(path);
    await expect(page, `${path} should send staff back to the overview`).toHaveURL(/\/admin\?denied=[a-z._]+$/);
    await expect(page.getByRole("alert").filter({ hasText: "You don't have access to" })).toBeVisible();
  }
});

test("customers are kept out of the staff workspace", async ({ page }) => {
  await signIn(page, "customer", accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/admin/leads");
  await expect(page).not.toHaveURL(/\/admin\/leads/);
});

test("signing out ends the staff session", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await crashes.assertHealthy();
});

test("a tab that was left open notices at the next click that somebody signed out in another one, or signed in as someone else", async ({ page, context }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const menu = page.getByRole("navigation").first();
  const other = await context.newPage();
  await other.goto("/admin");
  await other.getByRole("button", { name: "Sign out" }).click();
  await expect(other).toHaveURL(/\/admin\/sign-in$/);
  await signIn(other, "staff", accounts.bookkeeper);
  await expect(other).toHaveURL(/\/admin$/);
  // The menu and the page are those of the person who is signed in now.
  await menu.getByRole("link", { name: "Leads" }).first().click();
  await expect(page).toHaveURL(/\/admin\/leads$/);
  await expect(page.getByRole("heading", { level: 1, name: "Leads" })).toBeVisible();
  await expect(page.locator('nav a[href="/admin/customers"]')).toHaveCount(0);
  await other.getByRole("button", { name: "Sign out" }).click();
  await expect(other).toHaveURL(/\/admin\/sign-in$/);
  await menu.getByRole("link", { name: "Tasks" }).first().click();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await crashes.assertHealthy();
});

test("a contact without invoice rights cannot open the account's documents", async ({ page }) => {
  await signIn(page, "customer", accounts.siteContact);
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole("link", { name: "Documents" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Support" }).first()).toBeVisible();
  await page.goto("/portal/documents");
  await expect(page).toHaveURL(/\/portal\?unavailable=invoices$/);
  await expect(page.getByRole("status")).toContainText("isn’t part of your portal access");
});
