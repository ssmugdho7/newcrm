import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { accounts, assertNoHorizontalScroll, demoPassword, demoTotpSecret, signIn, totp, watchForCrashes } from "./helpers";

// Every page in the staff navigation and customer portal must render without the error
// boundary or a browser exception. Add new top-level pages here when you add them.
const adminPages = [
  "/admin", "/admin/settings", "/admin/notes", "/admin/notes/new", "/admin/notes/import", "/admin/notes/settings", "/admin/links", "/admin/leads", "/admin/leads?view=board", "/admin/leads/new", "/admin/projects", "/admin/projects?view=timeline", "/admin/projects/new", "/admin/project-statuses",
  "/admin/tasks", "/admin/tasks?view=board", "/admin/tasks/overview", "/admin/support", "/admin/customers", "/admin/customers/new", "/admin/customers/contacts", "/admin/customers/import", "/admin/estimates", "/admin/invoices", "/admin/payments", "/admin/credit-notes",
  "/admin/sales/new", "/admin/files", "/admin/addons", "/admin/appearance", "/admin/upload-types", "/admin/trash",
  "/admin/expenses", "/admin/expenses/new", "/admin/expenses/import", "/admin/expense-categories", "/admin/reports", "/admin/staff", "/admin/profile",
  "/admin/time", "/admin/calendar", "/admin/calendar/new", "/admin/calendar/events/new", "/admin/calendar/booking", "/admin/my-jobs", "/admin/reminders", "/admin/lead-settings",
  "/admin/contracts", "/admin/contracts/new", "/admin/contracts/types", "/admin/proposals", "/admin/proposals?view=board", "/admin/proposals/new", "/admin/agreements/templates", "/admin/agreements/templates/new", "/admin/support/new", "/admin/lead-forms", "/admin/lead-forms/new", "/admin/leads/import", "/admin/vendors", "/admin/vendors/new", "/admin/purchase-orders", "/admin/purchase-orders/new", "/admin/purchasing-items", "/admin/vendor-bills", "/admin/vendor-bills/new", "/admin/vendor-quotes", "/admin/vendor-quotes/new", "/admin/vendor-contracts", "/admin/vendor-contracts/new", "/admin/vendor-contracts/templates", "/admin/team", "/admin/team/activity", "/admin/applicants", "/admin/store", "/admin/tasks/new", "/admin/sales/settings", "/admin/support/departments",
  "/admin/knowledge-base", "/admin/knowledge-base/new", "/admin/knowledge-base/groups", "/admin/announcements", "/admin/announcements/new", "/admin/support/replies", "/admin/sales/items",
  "/admin/training", "/admin/training/books/new", "/admin/training/articles/new",
  "/admin/chat", "/admin/chat/new", "/admin/media", "/admin/accounting", "/admin/accounting/accounts/new", "/admin/accounting/journal", "/admin/accounting/journal/new", "/admin/accounting/reports", "/admin/accounting/settings", "/admin/accounting/checks", "/admin/accounting/checks/new", "/admin/accounting/reconcile", "/admin/accounting/budgets", "/admin/accounting/bank", "/admin/accounting/bank/import", "/admin/custom-fields", "/admin/email-templates", "/admin/email-templates/invoice.sent",
  "/admin/phone", "/admin/phone/settings", "/admin/telegram", "/admin/alarms", "/admin/solar", "/admin/solar/settings",
];
const portalPages = ["/portal", "/portal/documents", "/portal/statement", "/portal/agreements", "/portal/files", "/portal/support", "/portal/support/new", "/portal/profile", "/portal/help", "/portal/announcements"];

/** One page of a project's record, from the list at its side. */
const openProjectTab = (page: Page, name: string) => page.getByRole("navigation", { name: "Project pages" }).getByRole("link", { name: new RegExp(`^${name}`) }).click();

test("every administrator page renders", async ({ page }) => {
  // Over a hundred pages in one test: the default 30 s budget is per test, not per page, and the list keeps growing.
  test.setTimeout(Math.max(30_000, adminPages.length * 1_500));
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  for (const path of adminPages) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBeLessThan(400);
    await expect(page).toHaveURL(new RegExp(`${path.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`));
    await expect(page.locator("h1, h2").first(), path).toBeVisible();
  }
  await crashes.assertHealthy();
});

test("the sidebar groups links under parents and Settings finds any setting", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const nav = page.getByRole("navigation", { name: "Staff navigation" });
  await expect(nav.getByRole("link", { name: "Vendor bills" })).toBeHidden();
  const purchasing = nav.getByRole("button", { name: "Purchasing" });
  await purchasing.click();
  await expect(purchasing).toHaveAttribute("aria-expanded", "true");
  await nav.getByRole("link", { name: "Vendor bills" }).click();
  await expect(page).toHaveURL(/\/admin\/vendor-bills$/);
  await expect(nav.getByRole("link", { name: "Vendor bills" })).toHaveAttribute("aria-current", "page");
  await purchasing.click();
  await expect(nav.getByRole("link", { name: "Vendor bills" })).toBeHidden();

  // A page opened directly shows its parent open; only the most exact link is marked.
  await page.goto("/admin/sales/items");
  await expect(nav.getByRole("link", { name: "Price list" })).toHaveAttribute("aria-current", "page");
  await expect(nav.locator("[aria-current=page]")).toHaveCount(1);

  // On a short screen the sidebar scrolls to the current link, and Settings stays in view.
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/admin/calculators");
  await expect(nav.getByRole("link", { name: "Calculators" })).toBeInViewport({ ratio: 0.9 });
  await expect(nav.getByRole("link", { name: "Settings" })).toBeInViewport({ ratio: 0.9 });
  await page.setViewportSize({ width: 1280, height: 720 });

  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Search settings" });
  await search.fill("voicemail");
  await expect(page.locator(".settings-card")).toHaveCount(1);
  await search.fill("nothing like this");
  await expect(page.getByText("No setting matches")).toBeVisible();
  await search.fill("tax");
  await page.locator(".settings-card").filter({ hasText: "Sales settings" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/settings$/);
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("banner").getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/admin\/settings$/);

  // The command menu knows settings by the words people use.
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search or jump to" }).fill("greeting");
  await page.getByRole("option", { name: "Phone settings" }).click();
  await expect(page).toHaveURL(/\/admin\/phone\/settings$/);

  // The narrow rail widens to show a parent's links.
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await nav.getByRole("button", { name: "Finance" }).click();
  await expect(nav.getByRole("link", { name: "Expenses" })).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/admin/settings");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await nav.getByRole("button", { name: "Sales" }).click();
  await nav.getByRole("link", { name: "Contracts" }).click();
  await expect(page).toHaveURL(/\/admin\/contracts$/);
  await crashes.assertHealthy();
});

test("staff without grants see only their own links and settings", async ({ page }) => {
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  const nav = page.getByRole("navigation", { name: "Staff navigation" });
  for (const name of ["Purchasing", "Finance", "Sales", "Team"]) await expect(nav.getByRole("button", { name, exact: true })).toHaveCount(0);
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page.locator(".settings-card").filter({ hasText: "Your profile" })).toBeVisible();
  for (const name of ["Staff and permissions", "Add-ons and connections", "Phone settings", "Trash"]) await expect(page.getByText(name, { exact: true })).toHaveCount(0);
});

test("every customer portal page renders", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "customer", accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  for (const path of portalPages) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBeLessThan(400);
    await expect(page.locator("h1, h2").first(), path).toBeVisible();
  }
  await crashes.assertHealthy();
});

test("staff can create a lead and see it in the list", async ({ page }) => {
  const name = `E2E lead ${Date.now()}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/leads/new");
  const nameField = page.locator('input[name="name"]');
  await nameField.fill(name);
  await page.locator('input[name="company"]').fill("E2E Roofing");
  await nameField.press("Enter");
  await expect(page).not.toHaveURL(/\/admin\/leads\/new$/);
  await page.goto(`/admin/leads?q=${encodeURIComponent(name)}`);
  await expect(page.getByText(name).first()).toBeVisible();

  await page.getByRole("link", { name }).first().click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("E2E Roofing").first()).toBeVisible();
  await page.getByRole("navigation", { name: "Lead pages" }).getByRole("link", { name: "Notes" }).click();
  await page.locator('textarea[name="body"]').fill("Asked for a site visit next week");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator(".lead-notes")).toContainText("Asked for a site visit next week");
});

test("an administrator adds and renames statuses, sources and groups without leaving the form", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now() % 100000, lead = `E2E adjuster ${stamp}`, group = `E2E landlords ${stamp}`;
  const list = page.locator("dialog.list-window");
  const add = async (button: string, name: string) => {
    await page.getByRole("button", { name: button }).click();
    await list.locator('input[name="name"]').fill(name);
    await list.getByRole("button", { name: "Add", exact: true }).click();
    await expect(list).toHaveCount(0);
  };
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/leads/new");
  await page.locator('input[name="name"]').fill(lead);
  await add("Add or rename statuses", `E2E waiting ${stamp}`);
  await expect(page.locator('select[name="status"]').locator("option:checked")).toHaveText(`E2E waiting ${stamp}`);
  await add("Add or rename sources", `E2E yard sign ${stamp}`);
  await expect(page.locator('select[name="source"]').locator("option:checked")).toHaveText(`E2E yard sign ${stamp}`);

  // Another name for the status. The form behind the window stays as it is.
  await page.getByRole("button", { name: "Add or rename statuses" }).click();
  const row = list.getByLabel(`Name for E2E waiting ${stamp}`);
  await row.fill(`E2E adjuster visit ${stamp}`);
  await row.press("Enter");
  await expect(list.getByText("Saved", { exact: true })).toBeVisible();
  await list.locator('input[name="name"]').fill("Contacted");
  await list.locator('input[name="name"]').press("Enter");
  await expect(list.getByRole("alert")).toBeVisible();
  await list.getByRole("button", { name: "Close" }).click();
  await expect(list).toHaveCount(0);
  await expect(page.locator('select[name="status"]').locator("option:checked")).toHaveText(`E2E adjuster visit ${stamp}`);
  await expect(page.locator('input[name="name"]')).toHaveValue(lead);
  await page.getByRole("button", { name: "Create lead" }).click();
  await expect(page).toHaveURL(/created=1/);
  await page.goto(`/admin/leads?q=${encodeURIComponent(lead)}`);
  await expect(page.getByLabel(`Status for ${lead}`).locator("option:checked")).toHaveText(`E2E adjuster visit ${stamp}`);

  // A customer with nothing but a name and a group made on the spot.
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/admin/customers/new");
  await page.locator('input[name="name"]').fill(`E2E rentals ${stamp}`);
  await add("Add group", group);
  await expect(page.getByLabel(group, { exact: true })).toBeChecked();
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `E2E rentals ${stamp}` })).toBeVisible();
  await expect(page.locator(".record-header").getByText(group)).toBeVisible();
  await crashes.assertHealthy();

  // Whoever may not change the lists doesn't get the button.
  const context = await browser.newContext();
  const staff = await context.newPage();
  await signIn(staff, "staff", accounts.staff);
  await expect(staff).toHaveURL(/\/admin$/);
  await staff.goto("/admin/leads/new");
  await expect(staff.locator('select[name="status"]')).toBeVisible();
  await expect(staff.getByRole("button", { name: /^Add or rename/ })).toHaveCount(0);
  await context.close();
});

test("a tab that is older than the site loads itself again and goes on", async ({ page }) => {
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.waitForLoadState("networkidle");
  // The files of the version in this tab are gone from the server, until the page is loaded anew.
  const files = "**/frontend/assets/**";
  let missing = 0;
  await page.route(files, async (route) => { missing++; await route.fulfill({ status: 404, body: "" }); });
  page.on("request", (request) => { if (request.isNavigationRequest()) void page.unroute(files); });
  await page.getByRole("navigation", { name: "Staff navigation" }).getByRole("link", { name: "Leads", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Leads" })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/leads$/);
  expect(missing, "files asked for that are gone").toBeGreaterThan(0);
  await watchForCrashes(page).assertHealthy();
});

test.describe("phone width", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("sign-in pages and the portal fit without sideways scrolling", async ({ page }) => {
    for (const path of ["/admin/sign-in", "/sign-in"]) {
      await page.goto(path);
      await assertNoHorizontalScroll(page);
    }
    await signIn(page, "customer", accounts.customer);
    await expect(page).toHaveURL(/\/portal$/);
    await assertNoHorizontalScroll(page);
  });
});

test("frontend sends baseline security headers", async ({ request }) => {
  const response = await request.get("/sign-in");
  const headers = response.headers();
  expect(headers["x-powered-by"]).toBeUndefined();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("object-src 'none'");
});

/** Finds the customer on a sales form and picks the first match. */
async function chooseCustomer(page: Page, name: string) {
  await page.getByRole("combobox", { name: /^Customer/ }).fill(name);
  await page.locator(".party-list").getByRole("option").first().click();
}

test("a customer document link opens without signing in", async ({ page, browser }) => {
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/invoices?state=unpaid_any");
  await page.locator('table a[href^="/admin/sales/"]').first().click();
  const link = await page.getByRole("link", { name: /View as customer/ }).getAttribute("href");
  expect(link).toMatch(/^\/invoice\/\d+\/[A-Za-z0-9]{32}$/);

  const visitor = await browser.newPage();
  await visitor.goto(link!);
  await expect(visitor.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Customer sign in" })).toBeVisible();
  const wrong = await visitor.goto(link!.replace(/[A-Za-z0-9]{32}$/, "x".repeat(32)));
  expect(wrong?.status()).toBe(404);
  await visitor.close();
});

test("staff with two-step sign-in enter an app code after the password", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.twoStep);
  const code = page.locator('input[name="code"]');
  await expect(code).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await code.fill("000000");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator(".notice.error")).toContainText("didn't work");
  await code.fill(totp(demoTotpSecret));
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/profile");
  await expect(page.getByRole("heading", { name: "Two-step sign-in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New recovery codes" })).toBeVisible();
  await crashes.assertHealthy();
});

test("Continue with Google sends a PKCE request to Google and a forged return is refused", async ({ page, request }) => {
  await page.goto("/admin/sign-in");
  const google = page.getByRole("link", { name: "Continue with Google" });
  await expect(google).toBeVisible();
  const start = await request.get("/auth/google/start?area=staff", { maxRedirects: 0 });
  expect(start.status()).toBe(307);
  const target = new URL(start.headers()["location"]);
  expect(target.origin).toBe("https://accounts.google.com");
  expect(target.searchParams.get("code_challenge_method")).toBe("S256");
  expect(target.searchParams.get("redirect_uri")).toMatch(/\/auth\/google\/callback$/);
  expect(start.headers()["set-cookie"]).toMatch(/httponly/i);

  await page.goto("/auth/google/callback?code=forged&state=wrong");
  await expect(page).toHaveURL(/\/admin\/sign-in\?google=failed$/);
  await expect(page.locator(".notice.error")).toContainText("Google sign-in didn't finish");
});

/** Opens an empty contract for a customer. The text box starts formatted, like the legacy editor. */
async function startContract(page: Page, title: string, customer = "Morgan") {
  await page.goto("/admin/contracts");
  await page.getByRole("link", { name: "New contract" }).first().click();
  await expect(page).toHaveURL(/\/admin\/contracts\/new$/);
  await page.getByRole("combobox", { name: /Customer/ }).fill(customer);
  await page.locator(".party-list").getByRole("option").first().click();
  await page.locator('input[name="title"]').fill(title);
}

/** Saves a new contract and makes it ready to sign without an email. Returns the customer's link. */
async function saveAndMarkSent(page: Page) {
  await page.getByRole("button", { name: "Save contract" }).click();
  await expect(page).toHaveURL(/\/admin\/contracts\/\d+/);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Mark as sent" }).click();
  const link = page.locator('.contract-actions > a[href^="/contract/"]');
  await expect(link).toBeVisible();
  return (await link.getAttribute("href"))!;
}

async function drawIn(page: Page, pad: Locator) {
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height - 30);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 8 });
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 40, { steps: 8 });
  await page.mouse.up();
}

test("staff send a contract and the customer signs it from the link", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await startContract(page, "E2E roof agreement");
  await page.locator('input[name="value"]').fill("12500");
  await page.getByRole("tab", { name: "Content" }).click();
  await page.getByRole("radio", { name: "Plain text" }).check({ force: true });
  await page.locator('textarea[name="content"]').fill("Scope: replace the roof.\n\nTerms: half up front.");
  const href = await saveAndMarkSent(page);
  expect(href).toMatch(/^\/contract\/\d+\/[A-Za-z0-9]{32}$/);

  const visitor = await browser.newPage();
  await visitor.goto(href);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("E2E roof agreement");
  await visitor.locator('input[name="name"]').fill("Jamie Morgan");
  const pad = visitor.locator(".signature-pad canvas");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await visitor.mouse.move(box.x + 20, box.y + box.height - 30);
  await visitor.mouse.down();
  await visitor.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 8 });
  await visitor.mouse.move(box.x + box.width - 20, box.y + box.height - 40, { steps: 8 });
  await visitor.mouse.up();
  await visitor.locator('input[name="agree"]').check();
  await visitor.getByRole("button", { name: "Sign contract" }).click();
  await expect(visitor.getByText("Signed by Jamie Morgan")).toBeVisible();
  await expect(visitor.getByRole("img", { name: "Signature of Jamie Morgan" })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByRole("button", { name: "Sign contract" })).toHaveCount(0);
  // The customer keeps a PDF copy of the signed contract from the same link.
  const visitorPdf = visitor.waitForEvent("download");
  await visitor.getByRole("link", { name: "Download PDF" }).click();
  expect((await visitorPdf).suggestedFilename()).toMatch(/^contract-.+\.pdf$/);
  const comments = visitor.getByRole("region", { name: "Comments" });
  await comments.locator('input[name="author"]').fill("Jamie Morgan");
  await comments.locator('textarea[name="body"]').fill("Can the crew start on Monday?");
  await comments.getByRole("button", { name: "Send comment" }).click();
  await expect(comments.getByText("Can the crew start on Monday?")).toBeVisible();
  await assertNoHorizontalScroll(visitor);

  await page.reload();
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  const staffPdf = await page.request.get(await page.getByRole("link", { name: "Download PDF" }).getAttribute("href") ?? "");
  expect(staffPdf.status()).toBe(200);
  expect(staffPdf.headers()["content-type"]).toBe("application/pdf");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /^Comments/ }).click();
  const thread = page.getByRole("region", { name: "Comments" });
  await expect(thread.getByText("Can the crew start on Monday?")).toBeVisible();
  await expect(thread.getByText("Jamie Morgan")).toBeVisible();
  await thread.locator('textarea[name="body"]').fill("Yes, Monday at 8.");
  await thread.getByRole("button", { name: "Send comment" }).click();
  await expect(thread.getByText("Yes, Monday at 8.")).toBeVisible();
  await thread.getByRole("listitem").filter({ hasText: "Yes, Monday at 8." }).getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this comment?" });
  await dialog.locator('input[name="confirmation"]').fill("DELETE");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(thread.getByText("Yes, Monday at 8.")).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.getByRole("region", { name: "Comments" }).getByText("Can the crew start on Monday?")).toBeVisible();
  await visitor.close();
  await crashes.assertHealthy();
});

test("staff order from a subcontractor, receive it and book it as a job cost", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/vendors/new");
  await page.getByLabel("Company name").fill("Tampa Tile Pros");
  await page.getByLabel("Trade").fill("Tile");
  await page.getByRole("button", { name: "Add vendor" }).click();
  await expect(page).toHaveURL(/\/admin\/vendors\/\d+$/);
  await expect(page.getByText("No insurance on file")).toBeVisible();

  await page.getByRole("link", { name: "New order" }).click();
  await page.getByLabel("What is it for?").fill("Backsplash tile and labour");
  await page.getByLabel("Description").fill("Tile install");
  await page.getByLabel("Qty").fill("2");
  await page.getByLabel("Unit price").fill("450");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/purchase-orders\/\d+$/);
  await expect(page.getByText("$900.00").first()).toBeVisible();

  await page.getByRole("button", { name: "Mark as ordered" }).click();
  await page.getByRole("button", { name: "Mark as received" }).click();
  await page.getByRole("button", { name: "Record as expense" }).click();
  await page.getByRole("link", { name: "View expense" }).click();
  await expect(page).toHaveURL(/\/admin\/expenses\/\d+$/);
  const facts = page.locator(".record-facts dl");
  await expect(facts).toContainText("Tampa Tile Pros");
  await expect(facts).toContainText("Subcontractors");
  await crashes.assertHealthy();
});

test("staff write a subcontract from a template and the subcontractor signs it from the link", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const template = `E2E roofing terms ${Date.now() % 100000}`;
  await page.goto("/admin/vendor-contracts/templates");
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add template" }) });
  await add.locator('input[name="name"]').fill(template);
  await add.locator('textarea[name="body"]').fill("{vendor_name} will replace the roof for {contract_value}.");
  await add.getByRole("button", { name: "Add template" }).click();
  await expect(page.getByText("Template added.")).toBeVisible();

  await page.goto("/admin/vendor-contracts/new");
  await page.locator('select[name="vendor_id"]').selectOption({ index: 1 });
  await page.locator('select[name="template_id"]').selectOption({ label: template });
  await page.locator('input[name="title"]').fill("E2E roof labor");
  await page.locator('input[name="value"]').fill("12500");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/vendor-contracts\/\d+$/);
  await expect(page.locator('textarea[name="body"]')).toHaveValue(/will replace the roof for \$12,500\.00\./);
  const email = page.locator('input[name="email"]');
  if (await email.isEnabled()) await email.uncheck();
  await page.getByRole("button", { name: "Send for signature" }).click();
  const link = page.getByLabel("Signing link");
  await expect(link).toBeVisible();
  const href = await link.inputValue();
  expect(href).toMatch(/\/subcontract\/\d+\/[A-Za-z0-9]{40}$/);

  const visitor = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await visitor.goto(href);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("E2E roof labor");
  await assertNoHorizontalScroll(visitor);
  await visitor.locator('input[name="name"]').fill("Sam Sub");
  const pad = visitor.locator(".signature-pad canvas");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await visitor.mouse.move(box.x + 20, box.y + box.height - 30);
  await visitor.mouse.down();
  await visitor.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 8 });
  await visitor.mouse.move(box.x + box.width - 20, box.y + box.height - 40, { steps: 8 });
  await visitor.mouse.up();
  await visitor.locator('input[name="agree"]').check();
  await visitor.getByRole("button", { name: "Sign contract" }).click();
  await expect(visitor.getByText("By Sam Sub")).toBeVisible();
  await visitor.close();

  await page.reload();
  await expect(page.getByText("Signed", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Countersign for the company" })).toBeVisible();
  await crashes.assertHealthy();
});

test("staff share a vendor portal link and the vendor sends their insurance certificate", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const name = `E2E Portal Vendor ${Date.now() % 100000}`;
  await page.goto("/admin/vendors/new");
  await page.getByLabel("Company name").fill(name);
  await page.getByRole("button", { name: "Add vendor" }).click();
  await expect(page).toHaveURL(/\/admin\/vendors\/\d+$/);
  await page.getByRole("button", { name: "Create link" }).click();
  const link = page.getByLabel("Portal link");
  await expect(link).toBeVisible();
  const href = await link.inputValue();
  expect(href).toMatch(/\/vendor-portal\/\d+\/[A-Za-z0-9]{40}$/);

  const vendor = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await vendor.goto(href);
  await expect(vendor.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(vendor.getByText("No insurance on file")).toBeVisible();
  await vendor.locator('input[name="insurance_expires_on"]').fill("2030-06-30");
  await vendor.locator('input[name="file"]').setInputFiles({ name: "COI.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await assertNoHorizontalScroll(vendor);
  await vendor.getByRole("button", { name: "Send document" }).click();
  await expect(vendor.getByText("Portal · Certificate of insurance · COI.pdf")).toBeVisible();
  await expect(vendor.getByText("No insurance on file")).toHaveCount(0);
  await vendor.close();

  await page.reload();
  await expect(page.getByText("Portal · Certificate of insurance · COI.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByLabel("Portal link")).toHaveCount(0);
  const gone = await browser.newPage();
  const response = await gone.goto(href);
  expect(response?.status()).toBe(404);
  await gone.close();
  await crashes.assertHealthy();
});

test("staff open the online store and a customer orders on a phone, which makes an invoice", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const product = `E2E window washing ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/addons");
  const card = page.getByRole("region", { name: "Online store" });
  await expect(card).toBeVisible();
  if (await card.getByRole("button", { name: "Install Online store" }).isVisible()) await card.getByRole("button", { name: "Install Online store" }).click();
  await expect(card.locator(".pill").first()).toHaveText("Installed");
  await page.goto("/admin/store");
  await page.getByText("Add a product").click();
  await page.locator('input[name="name"]').fill(product);
  await page.locator('input[name="category"]').fill("Cleaning");
  await page.locator('input[name="price"]').fill("120");
  await page.locator('input[name="sale_price"]').fill("99.50");
  await page.locator('textarea[name="options"]').fill("Size: Two story = 150");
  await page.locator('input[name="image"]').setInputFiles({ name: "window.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("heading", { name: product })).toBeVisible();

  const visitor = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await visitor.goto("/store");
  await expect(visitor.getByRole("heading", { name: product })).toBeVisible();
  await expect(visitor.locator(".panel").filter({ hasText: product })).toContainText("$99.50");
  await assertNoHorizontalScroll(visitor);
  await signIn(visitor, "customer", accounts.customer);
  await expect(visitor).toHaveURL(/\/portal$/);
  await visitor.goto("/portal/store");
  await visitor.locator(".panel").filter({ hasText: product }).getByLabel("Choose an option").selectOption({ label: "Size: Two story · $150" });
  await visitor.getByRole("button", { name: `One more ${product}` }).click();
  await visitor.getByRole("button", { name: `One more ${product}` }).click();
  await expect(visitor.getByText("$300")).toBeVisible();
  await expect(visitor.getByText("2 items")).toBeVisible();
  await assertNoHorizontalScroll(visitor);
  if (process.env.E2E_SHOTS) await visitor.screenshot({ path: `${process.env.E2E_SHOTS}/portal-store.png` });
  await visitor.getByRole("button", { name: "Place order" }).click();
  await expect(visitor).toHaveURL(/\/portal\/documents\/\d+\?ordered=1$/, { timeout: 15_000 });
  await expect(visitor.getByRole("status").filter({ hasText: "Your order is in" })).toBeVisible();
  await expect(visitor.getByText("$300").first()).toBeVisible();
  await visitor.close();

  await page.goto("/admin/store");
  await expect(page.getByRole("region", { name: "Latest orders" })).toContainText(`2 × ${product} (Size: Two story)`);
  await crashes.assertHealthy();
});

test("someone applies for a job on a phone and the team reviews them", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const last = `Applicant${Date.now() % 100000}`;
  const visitor = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await visitor.goto("/recruitment/forms/application");
  await expect(visitor).toHaveURL(/\/forms\/job-application$/);
  await visitor.locator('input[name="first_name"]').fill("Jordan");
  await visitor.locator('input[name="last_name"]').fill(last);
  await visitor.locator('input[name="email"]').fill(`jordan${Date.now() % 100000}@example.test`);
  await visitor.locator('input[name="phone"]').fill("555-0142");
  await visitor.locator('select[name="position"]').selectOption("Roofer");
  await visitor.locator('select[name="employment_type"]').selectOption("Full time");
  await visitor.locator('input[name="experience"]').fill("4 years");
  for (const radio of await visitor.locator('input[type="radio"][value="yes"]').all()) await radio.check();
  await visitor.locator('input[name="resume"]').setInputFiles({ name: "resume.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await visitor.locator('input[name="agree"]').check();
  await visitor.locator('input[name="signed_name"]').fill(`Jordan ${last}`);
  await assertNoHorizontalScroll(visitor);
  await visitor.getByRole("button", { name: "Send application" }).click();
  await expect(visitor.getByRole("status")).toContainText("Thank you for applying");
  await visitor.close();

  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto(`/admin/applicants?q=${last}`);
  await page.getByRole("link", { name: `Jordan ${last}` }).click();
  await expect(page.getByText("Can you lift 50 pounds?")).toBeVisible();
  await expect(page.getByRole("link", { name: /Resume: resume\.pdf/ })).toBeVisible();
  await page.locator('select[name="status"]').selectOption("interview");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await crashes.assertHealthy();
});

test("a subcontractor applies through the public form and purchasing staff approve them", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const company = `E2E Gutters ${Date.now() % 100000}`;
  const visitor = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await visitor.goto("/forms/subcontractor-application");
  await visitor.locator('input[name="name"]').fill(company);
  await visitor.locator('input[name="trade"]').fill("Gutters");
  await visitor.locator('input[name="contact_name"]').fill("Gina Gulf");
  await visitor.locator('input[name="email"]').fill(`gina${Date.now() % 100000}@gulf.test`);
  await visitor.locator('input[name="phone"]').fill("555-0199");
  await visitor.locator('input[name="certificate"]').setInputFiles({ name: "COI.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await assertNoHorizontalScroll(visitor);
  await visitor.getByRole("button", { name: "Send application" }).click();
  await expect(visitor.getByRole("status")).toContainText("Thanks for applying");
  await visitor.close();

  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/vendors?application=pending");
  await page.getByRole("link", { name: company }).click();
  await expect(page.getByText("applied and is waiting for review.")).toBeVisible();
  await expect(page.getByText("Application · COI.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("applied and was approved.")).toBeVisible();
  await crashes.assertHealthy();
});

test("staff email a purchase order and the vendor confirms receipt from the link", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/purchase-orders/new");
  await page.locator('select[name="vendor"]').selectOption({ index: 1 });
  await page.getByLabel("What is it for?").fill("E2E emailed order");
  await page.getByLabel("Description").fill("Ridge vent");
  await page.getByLabel("Unit price").fill("42");
  await page.getByLabel("Notes for the vendor or your team").fill("Internal only: compare with the other quote");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/purchase-orders\/\d+$/);
  await page.locator('input[name="to"]').fill("orders@vendor.test");
  await page.locator('textarea[name="message"]').fill("Deliver to the back gate.");
  await page.getByRole("button", { name: "Send by email" }).click();
  const link = page.getByLabel("Vendor link");
  await expect(link).toBeVisible();
  const href = await link.inputValue();
  expect(href).toMatch(/\/purchase-order\/\d+\/[A-Za-z0-9]{40}$/);
  await expect(page.getByText("Ordered", { exact: true }).first()).toBeVisible();

  const vendor = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await vendor.goto(href);
  await expect(vendor.getByRole("heading", { level: 1 })).toHaveText("E2E emailed order");
  await expect(vendor.getByText("Deliver to the back gate.")).toBeVisible();
  await expect(vendor.getByText("Internal only")).toHaveCount(0);
  await assertNoHorizontalScroll(vendor);
  await vendor.locator('input[name="name"]').fill("Val Vendor");
  await vendor.getByRole("button", { name: "Confirm receipt" }).click();
  await expect(vendor.getByRole("status")).toContainText("Received by Val Vendor");
  await vendor.close();

  await page.reload();
  await expect(page.getByText(/Received by Val Vendor, confirmed/)).toBeVisible();
  await crashes.assertHealthy();
});

test("staff save a purchasing item and add it to a purchase order in one step", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const name = `E2E drip edge ${Date.now() % 100000}`;
  await page.goto("/admin/purchasing-items");
  await page.getByText("Add an item").click();
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add item" }) });
  await add.locator('input[name="name"]').fill(name);
  await add.locator('input[name="cost"]').fill("12.75");
  await add.locator('input[name="unit"]').fill("piece");
  await add.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("Item added.")).toBeVisible();
  await expect(page.locator("summary strong", { hasText: name })).toBeVisible();

  await page.goto("/admin/purchase-orders/new");
  await page.locator('select[name="saved_item"]').selectOption({ label: `${name} · $12.75` });
  await page.getByRole("button", { name: "Add saved item" }).click();
  await expect(page.locator('input[name="description"]')).toHaveValue(`${name} (per piece)`);
  await expect(page.locator('input[name="price"]')).toHaveValue("12.75");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("staff accept a vendor quote as an order, then pay the vendor's bill in two parts", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const title = `E2E gutters ${Date.now() % 100000}`;
  await page.goto("/admin/vendor-quotes/new");
  await page.locator('select[name="vendor_id"]').selectOption({ index: 1 });
  await page.locator('input[name="title"]').fill(title);
  await page.locator('input[name="amount"]').fill("1800");
  await page.getByRole("button", { name: "Add quote" }).click();
  await expect(page).toHaveURL(/\/admin\/vendor-quotes\/\d+$/);
  await page.getByRole("button", { name: "Accept quote" }).click();
  await page.getByRole("button", { name: "Turn into an order" }).click();
  await expect(page).toHaveURL(/\/admin\/purchase-orders\/\d+$/);
  await expect(page.getByText("$1,800.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Mark as ordered" }).click();

  await page.getByRole("link", { name: "Add vendor bill" }).click();
  await expect(page.locator('input[name="title"]')).toHaveValue(title);
  await expect(page.locator('input[name="amount"]')).toHaveValue("1800.00");
  await page.locator('input[name="number"]').fill("INV-E2E");
  await page.getByRole("button", { name: "Add bill" }).click();
  await expect(page).toHaveURL(/\/admin\/vendor-bills\/\d+$/);
  await expect(page.locator(".pill", { hasText: /^Unpaid$/ })).toBeVisible();
  const pay = () => page.locator("form").filter({ has: page.getByRole("button", { name: "Record payment" }) });
  await pay().locator('input[name="amount"]').fill("800");
  await pay().locator('input[name="reference"]').fill("Check 1042");
  await pay().getByRole("button", { name: "Record payment" }).click();
  await expect(page.locator(".pill", { hasText: /^Partly paid$/ })).toBeVisible();
  await expect(page.getByText("Check 1042")).toBeVisible();
  await expect(pay().locator('input[name="amount"]')).toHaveValue("1000.00");
  await pay().getByRole("button", { name: "Record payment" }).click();
  await expect(page.locator(".pill", { hasText: /^Paid$/ })).toBeVisible();
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("staff put two subcontractors on a project at once, then take them off", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/projects");
  await page.getByRole("link", { name: "Morgan Kitchen Renovation" }).first().click();
  await openProjectTab(page, "Subcontractors");
  await expect(page.getByRole("heading", { name: "Subcontractors" })).toBeVisible();
  await page.getByText("Add a subcontractor or supplier").click();
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add to project" }) });
  const names = (await add.locator(".people-option").allInnerTexts()).slice(0, 2).map((text) => text.split("\n").at(-1)!.trim());
  for (const name of names) await add.getByLabel(name).check();
  await add.locator('textarea[name="scope"]').fill("E2E cabinet install");
  await add.getByRole("button", { name: "Add to project" }).click();
  await expect(page.getByText("Added to the project.")).toBeVisible();
  for (const name of names) {
    const card = page.locator("details").filter({ has: page.locator("summary strong", { hasText: name }) });
    await card.locator("summary").click();
    await expect(card.locator('textarea[name="scope"]')).toHaveValue("E2E cabinet install");
    await card.getByRole("button", { name: "Remove from project" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
    await page.getByRole("dialog").getByRole("button", { name: /remove|delete/i }).click();
    await expect(card).toHaveCount(0);
  }
  await crashes.assertHealthy();
});

test("staff share a site photo and the customer signs off the project", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/projects");
  await page.getByRole("link", { name: "Morgan Kitchen Renovation" }).first().click();
  await openProjectTab(page, "Files and photos");
  await expect(page.getByRole("heading", { name: "Site photos and sign-offs" })).toBeVisible();
  await page.getByText("Add a photo").click();
  // A 1x1 PNG is enough for the server's image check.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.locator('input[name="photo"]').setInputFiles({ name: "cabinets.png", mimeType: "image/png", buffer: png });
  await page.locator('input[name="caption"]').fill("E2E cabinets installed");
  // The project files form on the same page has its own sharing checkbox.
  await page.locator("form").filter({ has: page.locator('input[name="photo"]') }).locator('input[name="customer_visible"]').check();
  await page.getByRole("button", { name: "Add photo" }).click();
  await expect(page.getByRole("img", { name: "E2E cabinets installed" })).toBeVisible();
  const projectUrl = page.url();
  const projectId = projectUrl.match(/\/admin\/projects\/(\d+)/)![1];

  const customer = await browser.newPage();
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  await customer.goto(`/portal/projects/${projectId}`);
  const photo = customer.getByRole("img", { name: "E2E cabinets installed" });
  await expect(photo).toBeVisible();
  // The picture loads after the page does.
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
  await customer.getByRole("button", { name: "Sign off on the work" }).click();
  const pad = customer.locator(".signature-pad canvas");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await customer.mouse.move(box.x + 20, box.y + box.height - 30);
  await customer.mouse.down();
  await customer.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 8 });
  await customer.mouse.move(box.x + box.width - 20, box.y + box.height - 40, { steps: 8 });
  await customer.mouse.up();
  await customer.locator('input[name="agree"]').check();
  await customer.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(customer.getByText("Signed. Thank you.")).toBeVisible();
  await customer.reload();
  await expect(customer.getByRole("img", { name: /^Signature of / }).first()).toBeVisible();
  await assertNoHorizontalScroll(customer);
  await customer.close();

  await page.reload();
  await expect(page.getByRole("img", { name: /^Signature of / }).first()).toBeVisible();
  await crashes.assertHealthy();
});

test.describe("crew on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("a crew member says they're on the way and the customer sees it in the portal", async ({ page, browser }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    // Book a visit starting shortly, in New York time like the form expects.
    const local = (offsetMinutes: number) => {
      const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(Date.now() + offsetMinutes * 60_000)).map((part) => [part.type, part.value]));
      return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
    };
    await page.goto("/admin/calendar/new");
    await page.locator('input[name="title"]').fill("E2E gutter install");
    await page.locator('input[name="service_type"]').fill("Install");
    await page.locator('input[name="starts_at"]').fill(local(10));
    await page.locator('input[name="ends_at"]').fill(local(130));
    await page.locator('select[name="project"]').selectOption({ label: "Morgan Kitchen Renovation" });
    await page.locator('input[name="client_visible"]').check();
    await page.locator('input[name="notify_client"]').check();
    await page.getByRole("button", { name: "Make a room" }).click();
    await page.getByRole("button", { name: "Book appointment" }).click();
    await expect(page.getByRole("heading", { name: "E2E gutter install" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Join the video call" })).toHaveAttribute("href", /^https:\/\/meet\.jit\.si\/SmartChoice-[0-9a-f]{20}$/);

    await page.goto("/admin/my-jobs");
    const job = page.locator(".crew-job").filter({ hasText: "E2E gutter install" });
    await expect(job.getByText("Install", { exact: true })).toBeVisible();
    await job.getByRole("button", { name: "On my way" }).click();
    await job.locator('select[name="eta_minutes"]').selectOption("15");
    await job.getByRole("button", { name: "Send" }).click();
    await expect(job.getByText(/is on the way, about 15 minutes out/)).toBeVisible();
    await expect(job.getByText("customer emailed")).toBeVisible();
    await assertNoHorizontalScroll(page);

    const customer = await browser.newPage();
    await signIn(customer, "customer", accounts.customer);
    await expect(customer).toHaveURL(/\/portal$/);
    await expect(customer.getByText(/Your crew is on the way, about 15 minutes out/)).toBeVisible();
    await customer.close();

    await job.getByRole("button", { name: "Arrived" }).click();
    await expect(job.getByText("On site")).toBeVisible();
    await job.getByRole("button", { name: "Job done" }).click();
    await job.locator('textarea[name="note"]').fill("Downspouts cleared");
    await job.getByRole("button", { name: "Mark done" }).click();
    await expect(job.locator(".pill").filter({ hasText: /^Completed$/ })).toBeVisible();
    await expect(job.getByText(/finished the job: Downspouts cleared/)).toBeVisible();
    await crashes.assertHealthy();
  });
});

test("filter buttons line up with the labelled fields beside them", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const pages = ["/admin/team", "/admin/accounting/journal", "/admin/accounting/reports", "/admin/work-log", "/admin/vendors",
    "/admin/purchase-orders", "/admin/purchasing-items", "/admin/vendor-bills", "/admin/vendor-quotes", "/admin/vendor-contracts"];
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of pages) {
      await page.goto(path);
      const bar = page.locator("form.filter-bar", { has: page.locator(".compact-field") }).first();
      // Measured in one go: a page that just opened still slides into its place.
      const [button, fields] = await bar.evaluate((form) => {
        const boxes = (selector: string) => [...form.querySelectorAll(selector)].map((node) => node.getBoundingClientRect().toJSON() as DOMRect);
        return [boxes("button").pop()!, boxes(".compact-field :is(input, select)")] as const;
      });
      // The field on the button's own line (on a phone the bar can wrap).
      const field = fields.filter((box) => Math.abs(box.top - button.top) < 30).pop();
      if (!field) continue;
      expect(Math.abs(field.bottom - button.bottom), `${path} at ${width}px: the button lines up with the fields`).toBeLessThanOrEqual(1);
    }
  }
});

test("payroll details stay masked until shown, and the view is recorded", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/team");
  await page.getByRole("link", { name: "Jordan Ellis" }).click();
  await expect(page).toHaveURL(/\/admin\/team\/\d+$/);
  await page.getByLabel("Job title").fill("Site lead");
  await page.getByLabel("Rate").fill("31.50");
  await page.getByLabel("SSN or tax ID").fill("123-45-6789");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("•••• 6789")).toBeVisible();
  await expect(page.getByText("123-45-6789")).toHaveCount(0);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByText("123-45-6789")).toBeVisible();
  await page.reload();
  await page.getByText("Who viewed full numbers").click();
  await expect(page.getByText(/viewed ssn or tax id/)).toBeVisible();
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

/** Finds the contact by email on the new-ticket form and picks the first one. */
async function chooseContact(page: Page, email: string) {
  await page.getByRole("combobox", { name: "Contact" }).fill(email);
  await page.getByRole("listbox").getByRole("option").first().click();
}

test("a customer attaches a file to an urgent ticket and staff open one for a phone call", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "customer", accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/portal/support/new");
  await page.locator('input[name="subject"]').fill("E2E leaking tap");
  await page.locator('select[name="priority"]').selectOption("urgent");
  await page.locator('textarea[name="message"]').fill("Water under the sink since this morning.");
  // Files can be added one after another, and the wrong one taken off again before sending.
  await page.locator('input[name="attachments"]').setInputFiles({ name: "sink-notes.txt", mimeType: "text/plain", buffer: Buffer.from("under the sink") });
  await page.locator('input[name="attachments"]').setInputFiles({ name: "wrong-file.txt", mimeType: "text/plain", buffer: Buffer.from("not this one") });
  await expect(page.getByRole("list", { name: "Attached files" }).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Remove wrong-file.txt" }).click();
  await expect(page.getByRole("list", { name: "Attached files" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("heading", { name: "E2E leaking tap" })).toBeVisible();
  await expect(page.getByText("Urgent priority")).toBeVisible();
  await expect(page.getByRole("link", { name: "wrong-file.txt" })).toHaveCount(0);
  const link = page.getByRole("link", { name: "sink-notes.txt" });
  const download = await page.request.get((await link.getAttribute("href"))!);
  expect(download.status()).toBe(200);
  expect(await download.text()).toBe("under the sink");
  await assertNoHorizontalScroll(page);

  const staff = await browser.newPage();
  await signIn(staff, "staff", accounts.admin);
  await expect(staff).toHaveURL(/\/admin$/);
  await staff.goto("/admin/support?priority=urgent");
  await expect(staff.getByRole("link", { name: /^E2E leaking tap/ })).toBeVisible();
  await staff.goto("/admin/support/new");
  await chooseContact(staff, accounts.customer);
  await staff.locator('input[name="subject"]').fill("E2E phone call about invoice");
  await staff.locator('textarea[name="message"]').fill("Called to ask about the deposit. Logged here so you can reply.");
  for (const name of ["Jordan Ellis", "Casey Nguyen"]) await staff.locator(".people-picker").getByLabel(name).check();
  await staff.getByRole("button", { name: "Submit ticket" }).click();
  await expect(staff.getByRole("heading", { name: "E2E phone call about invoice" })).toBeVisible();
  await expect(staff.getByRole("region", { name: "Ticket details" }).getByText("Casey Nguyen, Jordan Ellis")).toBeVisible();
  await expect(staff.locator('.page-heading select[name="status"]')).toHaveValue("awaiting_customer");
  await staff.close();

  await page.goto("/portal/support");
  await expect(page.getByRole("link", { name: /E2E phone call about invoice/ })).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator publishes a web form and a visitor's submission becomes an assigned lead", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/lead-forms/new");
  await page.locator('input[name="name"]').fill("E2E roof quote");
  await page.locator('select[name="field_company"]').selectOption("optional");
  await page.locator('textarea[name="success_message"]').fill("Thanks, a roofer will call you.");
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page.getByRole("heading", { name: "E2E roof quote" })).toBeVisible();
  const link = await page.getByLabel("Public link").inputValue();
  const path = new URL(link).pathname;
  expect(path).toMatch(/^\/forms\/wtl\/[A-Za-z0-9]{40}$/);

  const visitor = await browser.newPage({ viewport: { width: 375, height: 800 } });
  const response = await visitor.goto(`${path}?embed=1`);
  expect(response!.headers()["x-frame-options"]).toBeUndefined();
  expect(response!.headers()["content-security-policy"]).toContain("frame-ancestors *");
  await visitor.locator('input[name="name"]').fill("E2E Visitor Vega");
  await visitor.locator('input[name="email"]').fill("vega@example.test");
  await visitor.locator('input[name="company"]').fill("Vega Homes");
  await visitor.locator('textarea[name="description"]').fill("Leak over the garage.");
  await visitor.getByRole("button", { name: "Send" }).click();
  await expect(visitor.getByText("Thanks, a roofer will call you.")).toBeVisible();
  await assertNoHorizontalScroll(visitor);
  await visitor.close();

  // Other pages still refuse framing.
  const admin = await page.request.get("/sign-in");
  expect(admin.headers()["x-frame-options"]).toBe("DENY");
  await page.goto("/admin/leads?q=Vega");
  await expect(page.getByRole("link", { name: "E2E Visitor Vega" }).first()).toBeVisible();
  await page.goto("/admin/lead-forms");
  await expect(page.getByRole("row", { name: /E2E roof quote/ })).toContainText("1");
  await crashes.assertHealthy();
});

test("an administrator checks a lead spreadsheet, then imports it", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/leads/import");
  const csv = "Name,Email,Company\nE2E Import Iris,iris@example.test,Iris Decks\n,missing@example.test,\n";
  await page.locator('input[name="file"]').setInputFiles({ name: "leads.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  for (const name of ["Jordan Ellis", "Casey Nguyen"]) await page.locator(".people-picker").getByLabel(name).check();
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByText("1 lead is ready to import.")).toBeVisible();
  await expect(page.getByText(/Row 3: The name field is required/)).toBeVisible();
  // The checked file and the people stay in the form, so the import is one more click.
  await expect(page.getByRole("button", { name: "Remove leads.csv" })).toBeVisible();
  await expect(page.locator('input[name="assignee_ids"]:checked')).toHaveCount(2);
  await page.getByRole("button", { name: "Import leads" }).click();
  await expect(page.getByText("Imported 1 lead.")).toBeVisible();
  await page.goto("/admin/leads?q=Iris");
  await page.getByRole("link", { name: "E2E Import Iris" }).first().click();
  // Both people got the lead. On the lead's page one is taken off with the × and another added.
  const assigned = page.locator("section").filter({ has: page.getByRole("heading", { name: "Assigned to" }) });
  await expect(assigned.getByRole("listitem")).toHaveCount(2);
  await assigned.getByRole("button", { name: "Change" }).click();
  await assigned.getByRole("button", { name: "Remove Casey Nguyen" }).click();
  await assigned.getByLabel("Avery Bennett").check();
  await assigned.getByRole("button", { name: "Save" }).click();
  await expect(assigned.getByRole("listitem")).toHaveText([/Avery Bennett/, /Jordan Ellis/]);
  const template = await page.request.get("/frontend/lead-import-template.csv");
  expect(template.status()).toBe(200);
  await crashes.assertHealthy();
});

test("staff write a contract from a template with fields, and an administrator clears the signature", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/agreements/templates/new?kind=contract");
  await page.locator('input[name="name"]').fill("E2E fence template");
  await page.getByRole("radio", { name: "Plain text" }).check({ force: true });
  await page.locator('textarea[name="content"]').fill("This agreement is with ");
  await page.getByRole("button", { name: "Insert field" }).click();
  await page.getByRole("searchbox", { name: "Search fields" }).fill("company or account");
  await page.getByRole("button", { name: /Insert Customer: company or account name/ }).click();
  await expect(page.locator('textarea[name="content"]')).toHaveValue("This agreement is with {client_company}");
  await page.locator('textarea[name="content"]').press("End");
  await page.locator('textarea[name="content"]').pressSequentially(".\n\nInitials: {customer_initials}");
  await page.getByRole("button", { name: "Add template" }).click();
  await expect(page.getByText("Template saved.")).toBeVisible();

  await startContract(page, "E2E fence contract");
  await page.locator('input[name="value"]').fill("4200");
  await page.getByRole("tab", { name: "Templates" }).click();
  await page.getByRole("searchbox", { name: "Search templates" }).fill("E2E fence");
  await page.getByRole("button", { name: /E2E fence template/ }).click();
  await expect(page.locator(".template-preview")).toContainText("{client_company}");
  await page.getByRole("button", { name: "Replace the text" }).click();
  // The customer's name is in the text at once, and it follows the details.
  const editor = page.getByRole("textbox", { name: "Contract text" });
  await expect(editor).toContainText("This agreement is with Morgan");
  await editor.press("End");
  await page.getByRole("button", { name: "Insert field" }).click();
  await page.getByRole("searchbox", { name: "Search fields" }).fill("value");
  await page.getByRole("button", { name: /Insert .*value/i }).first().click();
  await expect(editor).toContainText("$4,200.00");
  await page.getByRole("tab", { name: "Contract information" }).click();
  await page.locator('input[name="value"]').fill("4500");
  await page.getByRole("tab", { name: "Content" }).click();
  await expect(editor).toContainText("$4,500.00");
  await assertNoHorizontalScroll(page);
  const href = await saveAndMarkSent(page);

  const visitor = await browser.newPage();
  await visitor.goto(href);
  await visitor.locator('input[name="name"]').fill("Jamie Morgan");
  await expect(visitor.locator('input[name="initials"]')).toHaveValue("JM");
  await drawIn(visitor, visitor.locator(".signature-pad.small canvas"));
  await drawIn(visitor, visitor.locator(".signature-pad:not(.small) canvas"));
  await visitor.locator('input[name="agree"]').check();
  await visitor.getByRole("button", { name: "Sign contract" }).click();
  await expect(visitor.getByText("Signed by Jamie Morgan")).toBeVisible();
  await expect(visitor.locator(".agreement-text").getByRole("img", { name: "JM" })).toBeVisible();

  await page.reload();
  await page.getByRole("tab", { name: "Content" }).click();
  await expect(page.locator(".agreement-signed")).toContainText("Signed by Jamie Morgan");
  await expect(page.locator(".agreement-signed")).toContainText("From IP address");
  await page.getByRole("tab", { name: "Contract information" }).click();
  await expect(page.locator('input[name="title"]')).toBeDisabled();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Clear signature" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.locator("dialog").getByRole("button", { name: "Clear signature" }).click();
  await expect(page.getByRole("button", { name: "Send for signature" })).toBeVisible();
  await page.getByRole("tab", { name: /^Comments/ }).click();
  await expect(page.getByText(/Signature cleared by/)).toBeVisible();
  await crashes.assertHealthy();
});

test("the contracts page has the legacy counters, charts, filters and row tools", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await startContract(page, "E2E gutters contract");
  await page.getByRole("button", { name: "Add or rename contract types" }).click();
  await page.locator('dialog input[name="name"]').fill("E2E gutters");
  await page.locator("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByLabel("Contract type", { exact: true })).toContainText("E2E gutters");
  await page.locator('input[name="value"]').fill("900");
  await page.locator('input[name="ends_on"]').fill("2020-01-01");
  await page.getByRole("button", { name: "Save contract" }).click();
  // The end date is before the start date, so nothing is saved and nothing typed is lost.
  await expect(page.locator(".save-note.bad")).toBeVisible();
  await expect(page.locator('input[name="title"]')).toHaveValue("E2E gutters contract");
  await page.locator('input[name="starts_on"]').fill("2019-01-01");
  await page.getByRole("button", { name: "Save contract" }).click();
  await expect(page).toHaveURL(/\/admin\/contracts\/\d+/);

  await page.goto("/admin/contracts");
  for (const name of [/Active/, /Expired/, /About to expire/, /Recently added/, /Trash/]) await expect(page.locator(".contract-counters").getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contracts value by type (USD)" })).toBeVisible();
  await page.locator(".type-chart").first().getByRole("link", { name: /E2E gutters/ }).click();
  const row = page.getByRole("row", { name: /E2E gutters contract/ });
  await expect(row).toHaveClass(/row-late/);
  await expect(row).toContainText("$900.00");
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("link", { name: "Excel or Google Sheets (CSV)" }).click();
  expect((await file).suggestedFilename()).toMatch(/^contracts-.+\.csv$/);
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "Project", exact: true }).uncheck();
  await expect(page.getByRole("columnheader", { name: "Project" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("columnheader", { name: "Project" })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 800 });
  await assertNoHorizontalScroll(page);
  await page.getByRole("checkbox", { name: "Select E2E gutters contract" }).check();
  await page.getByRole("button", { name: "Delete selected" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.locator("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await crashes.assertHealthy();
});

test("staff paste a formatted contract and the customer signs it with its layout", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await startContract(page, "E2E formatted contract");
  await page.getByRole("tab", { name: "Content" }).click();
  await page.getByRole("button", { name: "Edit HTML" }).click();
  await page.getByRole("textbox", { name: "Contract text HTML" }).fill('<h2 style="text-align:center">Home Improvement Contract</h2><table border="1" style="width:100%"><tr><td><strong>Customer</strong></td><td>{client_company}</td></tr></table><p onclick="alert(1)">Initials: {customer_initials}</p><script>window.hacked = 1</script>');
  await page.getByRole("button", { name: "Edit HTML" }).click();
  await expect(page.locator(".rich-text-area table")).toContainText("Morgan");
  const href = await saveAndMarkSent(page);

  const visitor = await browser.newPage({ viewport: { width: 375, height: 800 } });
  await visitor.goto(href);
  await expect(visitor.locator(".agreement-html h2")).toHaveText("Home Improvement Contract");
  await expect(visitor.locator(".agreement-html table")).toContainText("Morgan");
  expect(await visitor.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  await assertNoHorizontalScroll(visitor);
  await crashes.assertHealthy();
});

test("staff plan a contract with a video, milestones, an exhibit and a team, and preview it before sending", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await startContract(page, "E2E staged contract");
  await page.locator('input[name="value"]').fill("9000");
  await page.getByRole("tab", { name: "Content" }).click();
  const editor = page.getByRole("textbox", { name: "Contract text", exact: true });
  await editor.click();
  await editor.pressSequentially("Scope: a new roof.");
  page.once("dialog", (dialog) => dialog.accept("https://youtu.be/dQw4w9WgXcQ"));
  await page.getByRole("button", { name: "Insert video" }).click();
  await expect(editor.locator('iframe[src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Save contract" }).click();
  await expect(page).toHaveURL(/\/admin\/contracts\/\d+/);
  const address = page.url().split("?")[0];

  await page.getByRole("tab", { name: /^Milestones/ }).click();
  await page.getByRole("button", { name: "New milestone" }).click();
  await page.locator('input[name="name"]:visible').fill("Deposit");
  await page.locator('input[name="amount"]:visible').fill("3000");
  await page.getByRole("button", { name: "Add milestone" }).click();
  await page.getByRole("checkbox", { name: "Deposit" }).check();
  await expect(page.getByText("1 of 1 done")).toBeVisible();

  await page.getByRole("tab", { name: /^Attachments/ }).click();
  await page.locator('input[type="file"][name="file"]').setInputFiles({ name: "exhibit-a.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF") });
  await page.locator('select[name="label"]').selectOption({ label: "Exhibit" });
  await page.locator('input[name="customer_visible"]').check();
  await page.getByRole("button", { name: /Upload|Add file/ }).click();
  await expect(page.locator(".vendor-file-list").getByRole("link", { name: "exhibit-a.pdf" })).toBeVisible();

  // The draft as the customer will get it, with a form that can't sign.
  await page.getByRole("link", { name: "Preview as customer" }).click();
  await expect(page.getByText("This is what the customer will see. It hasn't been sent.")).toBeVisible();
  await expect(page.locator(".agreement-html")).toContainText("Scope: a new roof.");
  await expect(page.locator(".agreement-exhibits")).toContainText("exhibit-a.pdf");
  await expect(page.locator("[inert]").getByText("Sign contract")).toHaveCount(1);
  await page.setViewportSize({ width: 375, height: 800 });
  await assertNoHorizontalScroll(page);
  await page.goto(`${address}?tab=milestones`);
  await assertNoHorizontalScroll(page);
  await page.getByRole("link", { name: /Create invoice/ }).click();
  await expect(page.getByText(/For contract .*: E2E staged contract/)).toBeVisible();
  await expect(page.locator('input[name="description"]').first()).toHaveValue("Deposit");
  await expect(page.locator(".sales-totals")).toContainText("$3,000.00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+/);
  await page.goto(`${address}?tab=invoices`);
  await expect(page.locator(".contract-invoices")).toContainText("Deposit");
  await assertNoHorizontalScroll(page);

  // Someone who isn't on the team can't open it.
  await page.goto(address);
  await page.getByLabel(/Only the assigned staff, whoever wrote it/).check();
  await page.getByRole("button", { name: "Save contract" }).click();
  await expect(page.getByText("Only assigned staff")).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await signIn(other, "staff", accounts.staff);
  await expect(other).toHaveURL(/\/admin$/);
  await other.goto("/admin/contracts");
  await expect(other.getByText("E2E staged contract")).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a template goes in while Edit HTML is open, and is edited and deleted from the picker", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/agreements/templates/new?kind=contract");
  await page.locator('input[name="name"]').fill("E2E picker template");
  await page.getByRole("radio", { name: "Plain text" }).check({ force: true });
  await page.locator('textarea[name="content"]').fill("Text from the picker template.");
  await page.getByRole("button", { name: "Add template" }).click();
  await expect(page.getByText("Template saved.")).toBeVisible();

  await startContract(page, "E2E picker contract");
  await page.getByRole("tab", { name: "Content" }).click();
  await page.getByRole("button", { name: "Edit HTML" }).click();
  await page.getByRole("textbox", { name: "Contract text HTML" }).fill("<p>Old text</p>");
  await page.getByRole("tab", { name: "Templates" }).click();
  await page.getByRole("searchbox", { name: "Search templates" }).fill("E2E picker");
  await page.getByRole("button", { name: /E2E picker template/ }).click();
  await expect(page.getByRole("link", { name: "Edit template" })).toHaveAttribute("href", /\/admin\/agreements\/templates\/\d+$/);
  await page.getByRole("button", { name: "Replace the text" }).click();
  const source = page.getByRole("textbox", { name: "Contract text HTML" });
  await expect(source).toHaveValue(/Text from the picker template\./);
  await expect(source).not.toHaveValue(/Old text/);

  const field = `E2E crew size ${Date.now()}`;
  await page.getByRole("button", { name: "Insert field" }).click();
  await page.getByRole("button", { name: "New field" }).click();
  await page.locator(".new-merge-field").getByLabel("Field name").fill(field);
  await page.getByRole("button", { name: "Add and insert" }).click();
  await expect(source).toHaveValue(/\{[a-z0-9_]*crew_size[a-z0-9_]*\}/);

  await page.getByRole("tab", { name: "Templates" }).click();
  await page.getByRole("searchbox", { name: "Search templates" }).fill("E2E picker");
  if (await page.getByRole("button", { name: "Delete template" }).count() === 0) await page.getByRole("button", { name: /E2E picker template/ }).click();
  await page.getByRole("button", { name: "Delete template" }).click();
  const dialog = page.getByRole("dialog", { name: /Delete/ });
  await dialog.locator('input[name="confirmation"]').fill("DELETE");
  await dialog.getByRole("button", { name: "Delete template" }).click();
  await expect(page.getByRole("button", { name: /E2E picker template/ })).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a company card paid an expense, and the credit card report shows it", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const card = `E2E card ${Date.now()}`;
  await page.goto("/admin/accounting/accounts/new");
  await page.locator('input[name="name"]').fill(card);
  await page.locator('select[name="type"]').selectOption("credit_card");
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByRole("status")).toHaveText("Account added.");
  await page.goto("/admin/expenses/new");
  await page.locator('input[name="title"]').fill("E2E shingles");
  await page.locator('input[name="amount"]').fill("412.35");
  await page.locator('input[name="vendor"]').fill("E2E Supply House");
  await page.locator('select[name="paid_with"]').selectOption({ label: card });
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page).toHaveURL(/\/admin\/expenses(\?|\/\d+|$)/);
  await page.goto("/admin/accounting/reports");
  await page.getByRole("navigation", { name: "More reports" }).getByRole("link", { name: "Credit cards" }).click();
  await expect(page.getByRole("row", { name: new RegExp(card) }).first()).toContainText("$412.35");
  await expect(page.getByText("E2E Supply House").first()).toBeVisible();
  const file = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export" }).click();
  expect((await file).suggestedFilename()).toMatch(/\.csv$/);
  await page.setViewportSize({ width: 375, height: 800 });
  await assertNoHorizontalScroll(page);
  for (const name of ["Expenses by vendor", "Money in and out", "Profit and loss by month", "Who owes us", "Whom we owe", "Sales by customer", "Sales tax"]) {
    await page.getByRole("navigation", { name: "More reports" }).getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.locator(".notice.error")).toHaveCount(0);
    await assertNoHorizontalScroll(page);
  }
  await crashes.assertHealthy();
});

test("staff send an estimate, the customer signs it on a phone, and it becomes an invoice with a receipt", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const title = `E2E siding ${Date.now()}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/estimates");
  await page.getByRole("link", { name: "New estimate" }).first().click();
  await chooseCustomer(page, "Morgan");
  await page.locator('input[name="title"]').fill(title);
  await page.locator('input[name="description"]').fill("Siding");
  await page.locator('textarea[name="details"]').fill("Fiber cement\nTwo coats of paint");
  await page.locator('input[name="unit"]').fill("sq ft");
  await page.locator('input[name="quantity"]').fill("100");
  await page.locator('input[name="price"]').fill("9");
  await page.getByRole("button", { name: "Add line at bottom" }).click();
  await page.locator('input[name="description"]').nth(1).fill("Shutters");
  await page.locator('input[name="price"]').nth(1).fill("400");
  await page.getByLabel("Optional", { exact: true }).nth(1).check();
  await page.getByLabel("Count it in the total").uncheck();
  await expect(page.locator(".sales-totals")).toContainText("$900.00");
  await page.getByRole("button", { name: "Save and send" }).click();
  const send = page.getByRole("dialog", { name: "Send estimate to email" });
  await expect(send).toBeVisible();
  await send.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByText("Sent", { exact: true }).first()).toBeVisible();

  // A sent estimate can still be corrected, on the same link.
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.locator('input[name="price"]').first().fill("10");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".sales-totals")).toContainText("$1,000.00");
  const link = await page.getByRole("link", { name: /View as customer/ }).getAttribute("href");

  const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const visitor = await context.newPage();
  await visitor.goto(link!);
  await expect(visitor.getByText("Optional, not in the total")).toBeVisible();
  await assertNoHorizontalScroll(visitor);
  await visitor.locator('input[name="name"]').fill("Jamie Morgan");
  const pad = visitor.locator("canvas");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await visitor.mouse.move(box.x + 20, box.y + 40);
  await visitor.mouse.down();
  await visitor.mouse.move(box.x + box.width - 20, box.y + 90, { steps: 8 });
  await visitor.mouse.up();
  await visitor.locator('input[name="agree"]').check();
  await visitor.getByRole("button", { name: "Accept estimate" }).click();
  await expect(visitor.getByRole("img", { name: "Signature of Jamie Morgan" })).toBeVisible();
  await context.close();

  await page.reload();
  await expect(page.getByRole("img", { name: "Signature of Jamie Morgan" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Convert to invoice" }).click();
  await expect(page.getByText(/^Invoice INV-/i).first()).toBeVisible();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await page.getByRole("link", { name: "Payment", exact: true }).click();
  await page.locator('input[name="reference"]').fill(title);
  await page.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  await page.goto(`/admin/payments?q=${encodeURIComponent(title)}`);
  const receipt = await page.request.get(await page.getByRole("link", { name: /^Receipt/ }).first().getAttribute("href") ?? "");
  expect(receipt.headers()["content-type"]).toBe("application/pdf");
  await page.setViewportSize({ width: 375, height: 800 });
  await assertNoHorizontalScroll(page);
  await page.goto(`/admin/estimates?q=${encodeURIComponent(title)}`);
  await expect(page.getByRole("link", { name: /^Invoiced/ })).toBeVisible();
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("staff write a proposal with line items, move it on the board, and it becomes an invoice once signed", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const title = `E2E gutters ${Date.now()}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/proposals");
  await page.getByRole("link", { name: "New proposal" }).first().click();
  await chooseCustomer(page, "Morgan");
  await page.locator('input[name="title"]').fill(title);
  await page.locator('input[name="to_name"]').fill("Riley at the front desk");
  await page.getByRole("button", { name: "Add line", exact: true }).click();
  await page.locator('input[name="description"]').fill("Seamless gutters");
  await page.locator('input[name="quantity"]').fill("120");
  await page.locator('input[name="price"]').fill("10");
  await page.locator('input[name="discount"]').fill("200");
  await expect(page.locator(".sales-totals")).toContainText("$1,000.00");
  await page.getByRole("tab", { name: "Content" }).click();
  await page.locator(".rich-text-area").click();
  await page.keyboard.type("For {proposal_proposal_to}:");
  await page.keyboard.press("Enter");
  await page.keyboard.type("{proposal_items}");
  await page.getByRole("button", { name: "Save proposal" }).click();
  await expect(page).toHaveURL(/\/admin\/proposals\/\d+/);
  const address = page.url().split("?")[0];
  // The text shows the values themselves once it is saved.
  await expect(page.locator(".rich-text-area")).toContainText("For Riley at the front desk:");
  await expect(page.locator(".rich-text-area")).toContainText("1 item, $1,000.00");

  // On the board, "Move to" does what dragging does.
  await page.goto(`/admin/proposals?view=board&q=${encodeURIComponent(title)}`);
  const column = (name: string) => page.getByRole("region", { name: new RegExp(`^${name}, `) });
  await expect(column("Draft").getByRole("link", { name: title })).toBeVisible();
  await page.getByLabel(`Move ${title} to another status`).selectOption({ label: "Open" });
  await expect(column("Open").getByRole("link", { name: title })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  await assertNoHorizontalScroll(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(address);
  const link = await page.getByRole("link", { name: /View proposal/ }).getAttribute("href");
  const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const visitor = await context.newPage();
  await visitor.goto(link!);
  await expect(visitor.locator(".proposal-items")).toContainText("Seamless gutters");
  await expect(visitor.locator(".proposal-totals")).toContainText("$1,000.00");
  await assertNoHorizontalScroll(visitor);
  await visitor.locator('input[name="name"]').fill("Jamie Morgan");
  await visitor.locator('input[name="email"]').fill("jamie@example.com");
  const pad = visitor.locator("canvas").first();
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await visitor.mouse.move(box.x + 20, box.y + 40);
  await visitor.mouse.down();
  await visitor.mouse.move(box.x + box.width - 20, box.y + 90, { steps: 8 });
  await visitor.mouse.up();
  await visitor.locator('input[type="checkbox"]').check();
  await visitor.getByRole("button", { name: "Sign proposal" }).click();
  await expect(visitor.getByText("Signed by")).toBeVisible();
  await context.close();

  await page.reload();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Convert to invoice" }).click();
  await expect(page.getByText(/^Invoice INV-/i).first()).toBeVisible();
  await expect(page.locator(".sales-totals")).toContainText("$1,000.00");
  await page.goto(address);
  await expect(page.getByRole("link", { name: /^Invoice INV-/ })).toBeVisible();
  await crashes.assertHealthy();
});

test("staff give a percentage discount and order the lines", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/sales/new");
  await chooseCustomer(page, "Morgan");
  await page.locator('input[name="title"]').fill("E2E patio estimate");
  await page.locator('input[name="description"]').fill("Pavers");
  await page.locator('input[name="price"]').fill("1000");
  await page.getByRole("button", { name: "Add line at top" }).click();
  await page.locator('input[name="description"]').first().fill("Site prep");
  await page.locator('input[name="price"]').first().fill("200");
  await page.getByRole("button", { name: "Move item 1 down" }).click();
  await expect(page.locator('input[name="description"]').first()).toHaveValue("Pavers");
  await page.getByRole("combobox", { name: "Discount type" }).selectOption("percent");
  await page.locator('input[name="discount"]').fill("10");
  await expect(page.locator(".sales-totals")).toContainText("Discount (10%)");
  await expect(page.locator(".sales-totals")).toContainText("$1,080.00");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+$/);
  await expect(page.getByText("$1,080.00").first()).toBeVisible();
  await crashes.assertHealthy();
});

test("staff split an invoice into a deposit and balance, and the customer sees the schedule", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/sales/new");
  await chooseCustomer(page, "Morgan");
  await page.getByRole("radio", { name: "Invoice" }).check({ force: true });
  await expect(page.getByRole("radio", { name: "Invoice" })).toBeChecked();
  await page.locator('input[name="title"]').fill("E2E deck build");
  await page.locator('input[name="description"]').fill("Composite deck");
  await page.locator('input[name="price"]').fill("8000");
  await page.locator('input[name="split"]').check();
  await expect(page.getByText("Percentages add up to 100%.")).toBeVisible();
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+$/);
  await expect(page.getByRole("heading", { name: "Payment schedule" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Deposit/ })).toContainText("$4,000.00");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByRole("row", { name: /Balance on completion/ })).toContainText("Unpaid");
  const id = page.url().match(/\/admin\/sales\/(\d+)/)![1];
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  const staffPdf = await page.request.get(await page.getByRole("link", { name: "Download PDF" }).getAttribute("href") ?? "");
  expect(staffPdf.status()).toBe(200);
  expect(staffPdf.headers()["content-type"]).toBe("application/pdf");
  expect((await staffPdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const publicPath = await page.getByRole("link", { name: /View as customer/ }).getAttribute("href");

  // Staff checking the customer link don't count as the customer opening it.
  const told: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/record-views/")) told.push(request.url()); });
  await page.goto(publicPath!, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(told).toHaveLength(0);
  await page.goto(`/admin/sales/${id}`);
  await expect(page.getByText("The customer hasn't opened this yet.")).toBeVisible();

  const customer = await browser.newPage();
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  const opened = customer.waitForResponse((response) => response.url().includes("/portal/record-views/"));
  await customer.goto(`/portal/documents/${id}`);
  expect((await opened).status()).toBe(204);
  await page.reload();
  await page.getByText(/Opened by the customer once/).click();
  await expect(page.getByText(/in the portal/)).toBeVisible();
  await expect(customer.getByRole("row", { name: /Balance on completion/ })).toContainText("$4,000.00");
  const download = customer.waitForEvent("download");
  await customer.getByRole("link", { name: "Download PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/^invoice-.+\.pdf$/);

  // The sign-in free link from the email offers the same PDF without a session.
  const visitor = await browser.newContext();
  const anonymous = await visitor.newPage();
  const linkPage = await anonymous.goto(publicPath!);
  // Only invoice pages let Square's card form load; Square isn't configured here, so no card form shows.
  expect(linkPage?.headers()["content-security-policy"]).toContain("https://web.squarecdn.com");
  await expect(anonymous.getByRole("heading", { name: "Pay by card" })).toHaveCount(0);
  expect((await anonymous.request.get("/sign-in")).headers()["content-security-policy"]).not.toContain("squarecdn");
  const linkPdf = await anonymous.request.get(await anonymous.getByRole("link", { name: "Download PDF" }).getAttribute("href") ?? "");
  expect(linkPdf.status()).toBe(200);
  expect((await anonymous.request.get(`/document-pdf/staff/${id}`)).status()).toBe(401);
  await visitor.close();
  await customer.close();
  await crashes.assertHealthy();
});

test("a staff member adds a to-do without a project and finds it in their task list", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E call back about gutters ${Date.now()}`;
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/tasks");
  await page.getByRole("link", { name: "New task" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New task" })).toBeVisible();
  await expect(page.locator('input[name="client_visible"]')).toHaveCount(0);
  await page.locator('input[name="name"]').fill(name);
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.getByRole("button", { name: "Follow" }).click();
  await expect(page.getByRole("button", { name: "Stop following" })).toBeVisible();
  await page.getByRole("button", { name: "Stop following" }).click();
  await expect(page.getByRole("button", { name: "Follow", exact: true })).toBeVisible();
  await page.getByText("Edit task", { exact: true }).click();
  await page.getByLabel("Task status").selectOption("in_progress");
  await page.locator('input[name="due_on"]').fill("2030-01-15");
  await page.locator('input[name="repeat_every"]').fill("2");
  await page.locator('select[name="repeat_unit"]').selectOption("week");
  await page.getByRole("button", { name: "Update task" }).click();
  await expect(page.getByRole("button", { name: "Update task" })).toBeEnabled();
  await expect(page.getByText("Every 2 weeks")).toBeVisible();
  await expect(page.getByText("Next copy on")).toBeVisible();
  await page.goto("/admin/tasks?standalone=1");
  await expect(page.getByRole("link", { name }).first()).toBeVisible();
  await crashes.assertHealthy();
});

test("leads work like the old page: board, quick status, notes, activity, bulk change, junk and conversion with notes", async ({ page }) => {
  test.slow();
  const crashes = watchForCrashes(page);
  const stamp = Date.now(), first = `E2E porch ${stamp}`, second = `E2E patio ${stamp}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  for (const name of [first, second]) {
    await page.goto("/admin/leads/new");
    await page.locator('input[name="name"]').fill(name);
    if (name === first) await page.locator('input[name="contacted_today"]').check();
    await page.getByRole("button", { name: "Create lead" }).click();
    await expect(page).toHaveURL(/created=1/);
  }

  // The list: the status saves by itself, and several leads change at once.
  await page.goto(`/admin/leads?q=${stamp}`);
  await page.getByLabel(`Status for ${first}`).selectOption("contacted");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeAttached();
  await page.getByLabel("Select all").check();
  await page.getByRole("button", { name: "Change selected" }).click();
  const change = page.getByRole("dialog");
  await expect(change.getByRole("heading", { name: "Change 2 leads" })).toBeVisible();
  await change.locator('input[name="tags"]').fill(`e2e-${stamp}`);
  await change.getByRole("button", { name: "Save changes" }).click();
  await expect(change).toHaveCount(0);
  await expect(page.getByRole("link", { name: `e2e-${stamp}` })).toHaveCount(2);

  // The board: another column through the list on the card.
  await page.goto(`/admin/leads?view=board&q=${stamp}`);
  await page.getByLabel(`Move ${second} to another status`).selectOption("qualified");
  await expect(page.getByRole("region", { name: /^Qualified, 1/ }).getByRole("link", { name: second })).toBeVisible();

  // One lead: a note, the history, and out of the way as junk and back.
  await page.getByRole("link", { name: first }).click();
  await expect(page.getByRole("heading", { level: 1, name: first })).toBeVisible();
  const sections = page.getByRole("navigation", { name: "Lead pages" });
  await sections.getByRole("link", { name: "Notes" }).click();
  await page.locator('textarea[name="body"]').fill("Wants screens on three sides");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator(".lead-notes")).toContainText("Wants screens on three sides");
  await sections.getByRole("link", { name: "Activity" }).click();
  await page.getByLabel("What happened").fill("Drove by the house");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator("section#history")).toContainText("Drove by the house");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Mark as junk" }).click();
  await expect(page.getByRole("main").getByText("Junk", { exact: true })).toBeVisible();
  await page.goto(`/admin/leads?tag=e2e-${stamp}`);
  await expect(page.getByRole("link", { name: second, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: first })).toHaveCount(0);
  await page.goto(`/admin/leads?state=junk&q=${stamp}`);
  await page.getByRole("link", { name: first }).first().click();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Not junk" }).click();
  await expect(page.getByRole("main").getByText("Junk", { exact: true })).toHaveCount(0);

  // Converting brings the note along.
  await page.getByRole("link", { name: "Convert to customer" }).click();
  await page.locator('input[name="copy_notes"]').check();
  await page.getByRole("button", { name: "Convert lead" }).click();
  await expect(page.getByRole("heading", { level: 1, name: first })).toBeVisible();
  await page.goto(`${page.url().split("?")[0]}?tab=notes`);
  await expect(page.getByRole("main")).toContainText("Wants screens on three sides");
  await crashes.assertHealthy();
});

test("tasks work like the old page: related record, saved checklist, files, board, bulk change, copy and overview", async ({ page }) => {
  test.slow();
  const crashes = watchForCrashes(page);
  const stamp = Date.now(), name = `E2E measure gutters ${stamp}`, item = `Take photos ${stamp}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/tasks/new");
  await page.getByLabel("What it is about").selectOption("lead");
  await page.getByLabel("Search by name or number").fill("Bayview");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Bayview Addition" }).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="files"]').setInputFiles({ name: "roof.txt", mimeType: "text/plain", buffer: Buffer.from("north side") });
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Task created.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Bayview Addition" }).first()).toBeVisible();
  await expect(page.getByRole("main")).toContainText("roof.txt");

  // A checklist item gets a person and is kept for other tasks.
  await page.getByLabel("New checklist item").fill(item);
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await page.getByLabel(`Who does “${item}”`).selectOption({ label: "Casey Nguyen" });
  await page.getByRole("button", { name: `Keep “${item}” for other tasks` }).click();
  await expect(page.getByRole("button", { name: `Keep “${item}” for other tasks` })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel(`Who does “${item}”`).locator("option:checked")).toHaveText("Casey Nguyen");
  await page.getByRole("button", { name: "Saved items" }).click();
  await page.getByRole("button", { name: item, exact: true }).click();
  await expect(page.locator(".checklist li").filter({ hasText: item })).toHaveCount(2);

  // Copy it, change both at once, move one on the board.
  await page.getByRole("button", { name: "More" }).first().click();
  await page.getByRole("button", { name: "Copy task" }).click();
  const copy = page.getByRole("dialog");
  await copy.locator('input[name="name"]').fill(`${name} again`);
  await copy.getByRole("button", { name: "Copy task" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `${name} again` })).toBeVisible();
  await expect(page.locator(".checklist li").filter({ hasText: item })).toHaveCount(2);
  await page.goto(`/admin/tasks?q=${stamp}`);
  await page.getByLabel("Select all").check();
  await page.getByRole("button", { name: "Change selected" }).click();
  await page.getByRole("dialog").locator('select[name="priority"]').selectOption("high");
  await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel(`Priority of ${name}`, { exact: true })).toHaveValue("high");
  await page.goto(`/admin/tasks?view=board&q=${stamp}`);
  await page.getByLabel(`Move ${name} to another status`).selectOption("testing");
  await expect(page.getByRole("region", { name: /^Testing, 1/ }).getByRole("link", { name })).toBeVisible();

  // Editing keeps what it is about; completing it shows in the overview.
  await page.getByRole("region", { name: /^Testing, 1/ }).getByRole("link", { name }).click();
  await page.getByText("Edit task", { exact: true }).click();
  await page.locator('input[name="due_on"]').fill("2030-01-15");
  await page.getByRole("button", { name: "Update task" }).click();
  await expect(page.getByText("Jan 15, 2030").first()).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Bayview Addition" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByRole("button", { name: "Reopen task" })).toBeVisible();
  await page.goto("/admin/tasks/overview?month=2030-01");
  await expect(page.getByRole("main").getByRole("link", { name, exact: true })).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator sets company details and a tax rate, an invoice line uses it with a fractional quantity, and a file is attached", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const tax = `E2E County ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/invoices");
  await page.getByRole("main").getByRole("link", { name: "Sales settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sales settings" })).toBeVisible();
  const company = page.locator("form").filter({ has: page.getByRole("button", { name: "Save company details" }) });
  await company.locator('input[name="name"]').fill("E2E Roofing Co");
  await company.locator('textarea[name="address"]').fill("12 Main St\nAustin, TX 73301");
  await company.locator('input[name="logo"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64") });
  await company.getByRole("button", { name: "Save company details" }).click();
  await expect(page.getByText("Company details saved.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Current logo" })).toBeVisible();
  const add = page.locator("form").filter({ has: page.getByRole("heading", { name: "Add a tax" }) });
  await add.locator('input[name="name"]').fill(tax);
  await add.locator('input[name="rate"]').fill("1.5");
  await add.getByRole("button", { name: "Add tax" }).click();
  await expect(page.getByText("Tax added.")).toBeVisible();
  await expect(page.locator(".tax-rate-list")).toContainText(tax);
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalScroll(page);

  await page.goto("/admin/sales/new");
  await chooseCustomer(page, "Morgan");
  await page.getByRole("radio", { name: "Invoice" }).check({ force: true });
  await page.locator('input[name="title"]').fill("E2E mulch delivery");
  await page.locator('input[name="description"]').fill("Mulch (cubic yards)");
  await page.locator('input[name="quantity"]').fill("2.5");
  await page.locator('input[name="price"]').fill("100");
  await page.getByRole("checkbox", { name: `${tax} 1.5%` }).check();
  await expect(page.locator(".sales-totals")).toContainText("$3.75");
  await expect(page.locator(".sales-totals")).toContainText("$253.75");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+$/);
  await expect(page.locator(".sales-sheet")).toContainText(`${tax} (1.5%)`);
  await expect(page.locator(".sales-sheet")).toContainText("$253.75");

  // Attach a delivery note to the invoice, then remove it with typed confirmation.
  await page.getByRole("tab", { name: "Attachments" }).click();
  const files = page.locator(".vendor-files").filter({ has: page.getByRole("heading", { name: "Attachments" }) });
  await files.locator('input[name="file"]').setInputFiles({ name: "delivery-note.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e") });
  await files.getByRole("button", { name: "Upload" }).click();
  await expect(files.getByRole("link", { name: "delivery-note.pdf" })).toBeVisible();
  await assertNoHorizontalScroll(page);
  await files.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: "Remove file" }).click();
  await expect(files.getByText("No files yet.")).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator sets up a department and a customer files a ticket with it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E Gutters ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/support");
  await page.getByRole("link", { name: "Departments and services" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Departments and services" })).toBeVisible();
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add department" }) });
  await add.locator('input[name="name"]').fill(name);
  await add.locator('input[name="member_ids"]').first().check();
  await add.getByRole("button", { name: "Add department" }).click();
  await expect(page.getByText("Department added.")).toBeVisible();
  await expect(page.locator(".tax-rate-list")).toContainText(name);
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalScroll(page);

  const customer = await browser.newPage();
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  await customer.goto("/portal/support/new");
  await customer.locator('input[name="subject"]').fill("E2E gutter overflow");
  await customer.locator('select[name="support_department_id"]').selectOption({ label: name });
  await customer.locator('textarea[name="message"]').fill("Overflowing at the back corner.");
  await customer.getByRole("button", { name: "Submit ticket" }).click();
  await expect(customer.getByRole("heading", { name: "E2E gutter overflow" })).toBeVisible();
  await expect(customer.getByText(name)).toBeVisible();
  await customer.close();

  await page.goto("/admin/support");
  await page.getByRole("button", { name: "Filters" }).click();
  await page.locator('select[name="department"]').selectOption({ label: name });
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("link", { name: /^E2E gutter overflow/ })).toBeVisible();

  // Deleting from inside the edit form works (the confirmation has its own form).
  await page.goto("/admin/support/departments");
  const card = page.locator(".tax-rate-list > li").filter({ hasText: name });
  await card.locator("summary").first().click();
  await card.getByRole("button", { name: "Delete department" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".tax-rate-list > li").filter({ hasText: name })).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a bookkeeper with see-only access reads sales and purchasing but gets no edit controls", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.bookkeeper);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/sales");
  await expect(page).toHaveURL(/\/admin\/invoices$/);
  await expect(page.getByRole("heading", { level: 1, name: "Invoices" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New invoice" })).toHaveCount(0);
  await page.locator("tbody th a").first().click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+$/);
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  await expect(page.getByRole("link", { name: /Download PDF/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send to email" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);
  await expect(page.locator('input[name="file"]')).toHaveCount(0);
  await page.goto("/admin/reports");
  await expect(page.getByRole("heading", { level: 1, name: "Finance reports" })).toBeVisible();
  await page.goto("/admin/purchase-orders");
  await expect(page.getByRole("link", { name: "New order" })).toHaveCount(0);
  await page.goto("/admin/sales/new");
  await expect(page).toHaveURL(/\/admin\?denied=sales\.manage/);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/admin/expenses");
  await expect(page.getByRole("heading", { level: 1, name: "Expenses" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New expense" })).toHaveCount(0);
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("an administrator writes a help article that visitors and customers read, while staff-only articles stay private", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const subject = `E2E gutter cleaning ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/knowledge-base");
  await expect(page.getByRole("heading", { level: 1, name: "Knowledge base" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Office phone script for new leads" })).toBeVisible();
  await page.getByRole("link", { name: "New article" }).click();
  await page.locator('input[name="subject"]').fill(subject);
  await page.locator('select[name="knowledge_base_group_id"]').selectOption({ label: "Appointments & Scheduling" });
  const editor = page.getByRole("textbox", { name: "Article" });
  await editor.click();
  await editor.pressSequentially("Clean gutters twice a year.");
  await editor.press("Enter");
  await page.getByRole("button", { name: "Bulleted list" }).click();
  await editor.pressSequentially("Spring");
  await page.getByRole("button", { name: "Add article" }).click();
  await expect(page.getByRole("heading", { level: 1, name: subject })).toBeVisible();
  await expect(page.locator(".kb-body p").first()).toHaveText("Clean gutters twice a year.");
  await expect(page.locator(".kb-body li")).toHaveText("Spring");

  // A visitor who is not signed in finds it in the public help center, at the legacy CRM's paths.
  const visitor = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const visitorCrashes = watchForCrashes(visitor);
  await visitor.goto("/knowledge-base");
  await expect(visitor.getByRole("heading", { level: 1, name: "How can we help?" })).toBeVisible();
  await assertNoHorizontalScroll(visitor);
  await visitor.getByRole("searchbox", { name: "Search help articles" }).fill(subject);
  await visitor.getByRole("button", { name: "Search" }).click();
  await visitor.getByRole("link", { name: subject }).click();
  await expect(visitor).toHaveURL(/\/knowledge-base\/article\/e2e-gutter-cleaning-/);
  await expect(visitor.getByRole("heading", { level: 1, name: subject })).toBeVisible();
  await assertNoHorizontalScroll(visitor);
  const staffOnly = await visitor.goto("/knowledge-base/article/office-phone-script-for-new-leads");
  expect(staffOnly?.status()).toBe(404);
  await visitor.goto("/knowledge-base?q=phone+script");
  await expect(visitor.getByText("0 articles match")).toBeVisible();
  await visitorCrashes.assertHealthy();
  await visitor.close();

  // Customers read the same articles inside the portal.
  const customer = await browser.newPage();
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  await customer.getByRole("link", { name: "Help" }).first().click();
  await customer.getByRole("link", { name: "Appointments & Scheduling" }).click();
  await expect(customer.getByRole("link", { name: subject })).toBeVisible();
  await expect(customer.getByRole("link", { name: "Office phone script for new leads" })).toHaveCount(0);
  await customer.close();
  await crashes.assertHealthy();
});

test("an administrator announces something to customers, who see it on the portal home until they dismiss it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E roof crew update ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { level: 3, name: "Team meeting on Monday" })).toBeVisible();
  await page.getByRole("button", { name: "Communication" }).click();
  await page.getByRole("link", { name: "Announcements" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Announcements" })).toBeVisible();
  await page.getByRole("link", { name: "New announcement" }).click();
  await page.locator('input[name="name"]').fill(name);
  const editor = page.getByRole("textbox", { name: "Message" });
  await editor.click();
  await editor.pressSequentially("The crew arrives at 8 on Tuesday.");
  await page.locator('input[name="show_to_staff"]').uncheck();
  await page.locator('input[name="show_to_customers"]').check();
  await page.getByRole("button", { name: "Publish announcement" }).click();
  await expect(page).toHaveURL(/\/admin\/announcements$/);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("Customers");

  // The customer sees it on a phone, reads it in full, and dismisses it.
  const customer = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const customerCrashes = watchForCrashes(customer);
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  const card = customer.locator(".announcement-card", { hasText: name });
  await expect(card).toContainText("The crew arrives at 8 on Tuesday.");
  await expect(customer.getByText("Team meeting on Monday")).toHaveCount(0);
  await assertNoHorizontalScroll(customer);
  await card.getByRole("button", { name: `Dismiss “${name}”` }).click();
  await expect(card).toHaveCount(0);
  await customer.reload();
  await expect(customer.locator(".announcement-card", { hasText: name })).toHaveCount(0);
  await customer.goto("/portal/announcements");
  await expect(customer.getByRole("heading", { level: 2, name })).toBeVisible();
  await assertNoHorizontalScroll(customer);
  await customerCrashes.assertHealthy();
  await customer.close();

  // The administrator sees who dismissed it, then deletes it with typed confirmation.
  await page.reload();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("1 person");
  await page.getByRole("link", { name: `Edit “${name}”` }).click();
  await page.getByRole("button", { name: "Delete announcement" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: /Delete/ }).click();
  await expect(page).toHaveURL(/\/admin\/announcements$/);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
  await crashes.assertHealthy();
});

test("staff insert a saved reply into a ticket answer, with the customer's name filled in", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E roof leak follow-up ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);

  // An administrator adds a saved reply.
  await page.goto("/admin/support");
  await page.getByRole("link", { name: "Saved replies" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Saved replies" })).toBeVisible();
  await page.getByText("Add a saved reply").click();
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add reply" }) });
  await add.locator('input[name="name"]').fill(name);
  await add.locator('textarea[name="message"]').fill("Hi {contact_firstname},\nThe crew checked the flashing on [date].");
  await add.getByRole("button", { name: "Add reply" }).click();
  await expect(page.getByText("Saved reply added.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search saved replies" }).fill(name);
  await page.getByRole("searchbox", { name: "Search saved replies" }).press("Enter");
  await expect(page.getByText("1 saved reply match")).toBeVisible();

  // On a ticket, the picker finds it and fills in the contact's first name.
  await page.goto("/admin/support/new");
  await chooseContact(page, accounts.customer);
  await page.locator('input[name="subject"]').fill("E2E saved reply ticket");
  await page.locator('textarea[name="message"]').fill("Logged from a phone call.");
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("heading", { name: "E2E saved reply ticket" })).toBeVisible();
  await page.getByRole("button", { name: "Insert saved reply" }).click();
  const picker = page.getByRole("dialog", { name: "Insert a saved reply" });
  await picker.getByRole("searchbox", { name: "Search saved replies" }).fill("flashing");
  await picker.getByRole("searchbox", { name: "Search saved replies" }).press("Enter");
  await picker.getByRole("button", { name: `Insert “${name}”` }).click();
  await expect(picker).toHaveCount(0);
  const reply = page.locator('textarea[name="message"]');
  await expect(reply).toHaveValue("Hi Jamie,\nThe crew checked the flashing on [date].");
  await expect(page.getByText("Fill in the [brackets]")).toBeVisible();
  await reply.fill("Hi Jamie,\nThe crew checked the flashing on Monday.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();
  await expect(page.getByText("The crew checked the flashing on Monday.")).toBeVisible();

  // The picker works at phone width too.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Insert saved reply" }).click();
  await expect(page.getByRole("dialog", { name: "Insert a saved reply" }).getByRole("button", { name: /^Insert “/ }).first()).toBeVisible();
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("staff build an estimate from the price list, and a sales manager adds an item to it", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E gutter guard ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);

  // Add an item to the price list.
  await page.goto("/admin/estimates");
  await page.getByRole("main").getByRole("link", { name: "Price list" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Price list" })).toBeVisible();
  await expect(page.getByText("Old exterior paint rate")).toHaveCount(0);
  await page.getByText("Add an item").click();
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add item" }) });
  await add.locator('input[name="description"]').fill(name);
  await add.locator('textarea[name="long_description"]').fill("Mesh guards, front and back");
  await add.locator('input[name="rate"]').fill("12.50");
  await add.locator('input[name="unit"]').fill("Linear ft");
  await add.locator('select[name="sales_item_group_id"]').selectOption({ label: "Plumbing" });
  await add.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("Item added to the price list.")).toBeVisible();

  // Use it, and another item, on a new estimate.
  await page.goto("/admin/sales/new");
  await chooseCustomer(page, "Morgan");
  await page.locator('input[name="title"]').fill("E2E gutters and plumbing");
  await page.getByRole("button", { name: "Add from price list" }).click();
  const picker = page.getByRole("dialog", { name: "Add from price list" });
  await picker.getByRole("searchbox", { name: "Search the price list" }).fill("gutter guard");
  await picker.getByRole("button", { name: `Add “${name}”` }).click();
  await picker.getByRole("searchbox", { name: "Search the price list" }).fill("");
  await picker.locator("select").selectOption({ label: "Plumbing" });
  await picker.getByRole("button", { name: "Add “Water heater install”" }).click();
  await expect(picker.getByText("2 added.")).toBeVisible();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(picker).toHaveCount(0);
  const lines = page.locator('input[name="description"]');
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toHaveValue(name);
  await expect(page.locator('textarea[name="details"]').first()).toHaveValue("Mesh guards, front and back");
  await expect(page.locator('input[name="unit"]').first()).toHaveValue("Linear ft");
  await expect(page.locator('input[name="price"]').nth(1)).toHaveValue("1450.00");
  await page.locator('input[name="quantity"]').first().fill("40");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+$/);
  await expect(page.getByText(name).first()).toBeVisible();
  await expect(page.getByText("$1,950.00").first()).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/admin/sales/items");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("an administrator shares a training book with one staff member, and customers read only the guides meant for them", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now() % 100000;
  const bookName = `E2E roofing crew book ${stamp}`;
  const title = `E2E ladder safety ${stamp}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Files and guides" }).click();
  await page.getByRole("link", { name: "Training" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Training" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Office procedures", exact: true })).toBeVisible();

  // A book only Jordan Ellis may read.
  await page.getByRole("link", { name: "New book" }).click();
  await page.locator('input[name="name"]').fill(bookName);
  await page.getByLabel("Only the people I choose (and whoever created the book)").check();
  await page.getByRole("searchbox", { name: "Find a name" }).fill("jordan");
  await expect(page.locator('input[name="member_ids"]:visible')).toHaveCount(1);
  await page.locator(".people-picker").getByLabel("Jordan Ellis").check();
  await page.getByRole("button", { name: "Add book" }).click();
  await expect(page.getByRole("heading", { level: 1, name: bookName })).toBeVisible();
  await expect(page.getByText("Readers: Jordan Ellis")).toBeVisible();

  // An article in it.
  await page.getByRole("link", { name: "New article" }).click();
  await page.locator('input[name="title"]').fill(title);
  const editor = page.getByRole("textbox", { name: "Article" });
  await editor.click();
  await editor.pressSequentially("Tie off the ladder before climbing.");
  await page.getByRole("button", { name: "Add article" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.locator(".kb-body p").first()).toHaveText("Tie off the ladder before climbing.");

  // Jordan finds it by searching; the administrators-only book stays hidden from them.
  const staff = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const staffCrashes = watchForCrashes(staff);
  await signIn(staff, "staff", accounts.staff);
  await expect(staff).toHaveURL(/\/admin$/);
  await staff.goto("/admin/training");
  await expect(staff.getByRole("link", { name: bookName, exact: true })).toBeVisible();
  await expect(staff.getByRole("link", { name: "Office procedures", exact: true })).toHaveCount(0);
  await expect(staff.getByRole("link", { name: "New book" })).toHaveCount(0);
  await assertNoHorizontalScroll(staff);
  await staff.getByRole("searchbox", { name: "Search training articles" }).fill(`ladder safety ${stamp}`);
  await staff.getByRole("searchbox", { name: "Search training articles" }).press("Enter");
  await staff.getByRole("link", { name: title }).click();
  await expect(staff.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await assertNoHorizontalScroll(staff);
  await staffCrashes.assertHealthy();
  await staff.close();

  // Another staff member doesn't see the book at all.
  const other = await browser.newPage();
  await signIn(other, "staff", accounts.bookkeeper);
  await expect(other).toHaveURL(/\/admin$/);
  await other.goto("/admin/training");
  await expect(other.getByRole("link", { name: "Getting started", exact: true })).toBeVisible();
  await expect(other.getByRole("link", { name: bookName, exact: true })).toHaveCount(0);
  await other.close();

  // Customers see the customer guide book on the Help page, without the internal article.
  const customer = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const customerCrashes = watchForCrashes(customer);
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  await customer.goto("/portal/help");
  await customer.getByRole("link", { name: "Your project with us", exact: true }).click();
  await expect(customer.getByRole("link", { name: "Estimator checklist" })).toHaveCount(0);
  await customer.getByRole("link", { name: "Preparing your home" }).click();
  await expect(customer.getByRole("heading", { level: 1, name: "Preparing your home" })).toBeVisible();
  await assertNoHorizontalScroll(customer);
  await customerCrashes.assertHealthy();
  await customer.close();

  // The administrator deletes the article, then the empty book, with typed confirmation.
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Delete article" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: /Delete/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: bookName })).toBeVisible();
  await page.getByRole("link", { name: "Edit book" }).click();
  await page.getByRole("button", { name: "Delete book" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: /Delete/ }).click();
  await expect(page).toHaveURL(/\/admin\/training$/);
  await expect(page.getByRole("link", { name: bookName, exact: true })).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a project that needs a permit can't be finished until its final inspection passes", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/projects/new");
  await page.locator('select[name="customer_account_id"]').selectOption({ index: 1 });
  await page.locator('input[name="name"]').fill("E2E permit reroof");
  await page.locator('textarea[name="summary"]').fill("Tear-off and new shingles");
  await page.locator('input[name="permit_required"]').check();
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "E2E permit reroof" })).toBeVisible();
  const project = page.url().match(/projects\/(\d+)/)![1];
  await openProjectTab(page, "Permits");

  const permits = page.locator("section").filter({ has: page.getByRole("heading", { name: "Permits and inspections" }) });
  await expect(permits.getByText(/can't be finished until each permit/)).toBeVisible();
  await permits.getByText("Add a permit").click();
  await permits.locator('input[name="permit_type"]').fill("Roofing");
  await permits.locator('select[name="stage"]').selectOption("issued");
  await permits.locator('input[name="permit_number"]').fill("R-2041");
  await permits.getByRole("button", { name: "Add permit" }).click();
  await expect(permits.locator(".pill").filter({ hasText: "Permit issued" })).toBeVisible();

  const mark = async () => {
    await page.getByRole("button", { name: "Mark as" }).click();
    await page.getByRole("button", { name: "Completed", exact: true }).click();
  };
  await mark();
  await expect(page.getByText("Record a passed final inspection for each required permit before finishing this project.")).toBeVisible();

  await permits.getByText("Roofing").click();
  const card = permits.locator("li").filter({ hasText: "Roofing" });
  await card.locator('select[name="stage"]').selectOption("final_passed");
  await card.getByRole("button", { name: "Save permit" }).click();
  await expect(permits.getByText("Every permit has passed final inspection.")).toBeVisible();

  await page.goto(`/admin/projects/${project}`);
  await mark();
  await expect(page.locator(".record-header .pill").filter({ hasText: "Completed" })).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator sets up a Facebook lead ads route and gets the webhook address", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/lead-forms/new");
  await page.locator('input[name="channel"][value="facebook"]').check();
  await expect(page.locator('select[name="field_email"]')).toHaveCount(0);
  await page.locator('input[name="name"]').fill("E2E Facebook roofing ads");
  await page.locator('input[name="facebook_form_id"]').fill("123456789");
  await page.locator('select[name="source"]').selectOption("other");
  await page.getByRole("button", { name: "Create route" }).click();
  await expect(page.getByRole("heading", { name: "Connect Facebook" })).toBeVisible();
  await expect(page.getByText(/Facebook intake is off until/)).toBeVisible();
  await expect(page.locator("input[readonly]").first()).toHaveValue(/\/api\/v1\/public\/webhooks\/facebook-leads$/);
  await page.goto("/admin/lead-forms");
  await expect(page.getByRole("row").filter({ hasText: "E2E Facebook roofing ads" })).toContainText("Facebook lead ads (form 123456789)");
  await crashes.assertHealthy();
});

test("a project manager drafts and approves a change order, then downloads the closeout PDF", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/projects");
  await page.getByRole("link", { name: "Morgan Kitchen Renovation" }).first().click();
  await openProjectTab(page, "Change orders");
  const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: "Change orders" }) });
  await panel.getByText("Draft a change order").click();
  await panel.locator('input[name="title"]').fill("E2E add pantry shelving");
  await panel.locator('input[name="amount"]').fill("1,250.50");
  await panel.getByRole("button", { name: "Save draft" }).click();
  const card = panel.locator("li").filter({ hasText: "E2E add pantry shelving" });
  await expect(card.locator(".pill").filter({ hasText: "Draft" })).toBeVisible();
  await card.locator("summary").click();
  await card.locator('input[name="approval_reference"]').fill("Signed copy from Morgan");
  await card.getByRole("button", { name: "Approve change order" }).click();
  await expect(card.locator(".pill").filter({ hasText: "Approved" })).toBeVisible();
  await expect(panel.getByText(/Approved changes: \$1,250\.50/)).toBeVisible();

  const download = page.waitForEvent("download");
  await panel.getByRole("link", { name: "Closeout PDF" }).click();
  expect((await download).suggestedFilename()).toBe("closeout-morgan-kitchen-renovation.pdf");
  await crashes.assertHealthy();
});

test("two staff members chat, and nobody else can open their conversation", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const text = `E2E ladder is in the blue van ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Communication" }).click();
  await page.getByRole("link", { name: "Team chat", exact: true }).click();
  await page.getByRole("link", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: "Jordan Ellis" }).click();
  await expect(page).toHaveURL(/\/admin\/chat\/\d+$/);
  const address = new URL(page.url()).pathname;
  await page.locator('textarea[name="message"]').fill(text);
  await page.locator('textarea[name="message"]').press("Enter");
  await expect(page.getByRole("log").getByText(text)).toBeVisible();
  await expect(page.locator('textarea[name="message"]')).toHaveValue("");

  // The other person sees a count, reads it on a phone, reacts and answers with a picture.
  const staff = await browser.newPage({ viewport: { width: 375, height: 740 } });
  const staffCrashes = watchForCrashes(staff);
  await signIn(staff, "staff", accounts.staff);
  await expect(staff).toHaveURL(/\/admin$/);
  const badge = staff.getByRole("link", { name: /^Team messages/ });
  const before = Number((await badge.getAttribute("aria-label"))?.match(/(\d+) unread/)?.[1] ?? 0);
  expect(before).toBeGreaterThan(0);
  await badge.click();
  await assertNoHorizontalScroll(staff);
  await staff.locator(`a[href="${address}"]`).click();
  const bubble = staff.getByRole("listitem").filter({ hasText: text });
  await expect(bubble).toBeVisible();
  await bubble.getByRole("button", { name: /^Options for this message/ }).click();
  await bubble.getByRole("button", { name: "React with 👍" }).click();
  await expect(bubble.getByRole("button", { name: /^👍 from/ })).toBeVisible();
  await staff.locator('input[name="file"]').setInputFiles({ name: "van.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64") });
  await staff.getByRole("button", { name: "Send" }).click();
  await expect(staff.getByRole("img", { name: "Picture: van.png" }).last()).toBeVisible();
  await assertNoHorizontalScroll(staff);
  // Reading it lowers the count; the seeded group may still have unread messages.
  await expect.poll(async () => Number((await badge.getAttribute("aria-label"))?.match(/(\d+) unread/)?.[1] ?? 0)).toBeLessThan(before);
  await staffCrashes.assertHealthy();
  await staff.close();

  // It arrives on the first screen without a reload.
  await expect(page.getByRole("img", { name: "Picture: van.png" }).last()).toBeVisible({ timeout: 15_000 });
  const mine = page.getByRole("listitem").filter({ hasText: text });
  await mine.getByRole("button", { name: /^Options for this message/ }).click();
  await mine.getByRole("button", { name: "Remove" }).click();
  await page.locator('input[name="confirmation"]').fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("log").getByText(text)).toHaveCount(0);
  await expect(page.getByText("You removed a message.").last()).toBeVisible();
  await crashes.assertHealthy();

  const other = await browser.newPage();
  await signIn(other, "staff", accounts.bookkeeper);
  await expect(other).toHaveURL(/\/admin$/);
  await other.goto(address);
  await expect(other.getByRole("heading", { level: 1, name: "404" })).toBeVisible();
  await expect(other.getByText(text)).toHaveCount(0);
  await other.close();
});

test("a staff member starts a group, renames it and deletes it", async ({ page }) => {
  const name = `E2E decks ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/chat/new");
  await page.locator('input[name="name"]').fill(name);
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Start group" }).click();
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  await page.getByRole("link", { name: "Group details" }).click();
  await page.locator('input[name="name"]').fill(`${name} team`);
  await page.getByRole("button", { name: "Save group" }).click();
  await expect(page.getByRole("heading", { level: 2, name: `${name} team` })).toBeVisible();
  await page.getByRole("link", { name: "Group details" }).click();
  await page.getByRole("button", { name: "Delete group" }).click();
  await page.locator('input[name="confirmation"]').fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/admin\/chat$/);
  await expect(page.getByRole("link", { name: new RegExp(`${name} team`) })).toHaveCount(0);
});

test("a project manager plans days in the scope of work and turns them into tasks on a phone", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/projects");
  await page.getByRole("link", { name: "Covered Patio Planning" }).first().click();
  await page.getByRole("link", { name: "Edit project" }).first().click();
  await expect(page).toHaveURL(/\/edit$/);
  const edit = page.locator("form").filter({ has: page.locator('textarea[name="scope_of_work"]') });
  await edit.locator('input[name="starts_on"]').fill("2027-03-01");
  await edit.locator('textarea[name="scope_of_work"]').fill("Patio for the Morgans.\nDay 1: Layout and footings\nMark posts with the customer\nDay 3 - Set posts\nDay 8: Roof panels");
  await edit.getByRole("button", { name: "Update project" }).click();
  await expect(page.getByText("Project updated.")).toBeVisible();

  const schedule = page.locator("section").filter({ has: page.getByRole("heading", { name: "Execution schedule" }) });
  await expect(schedule.getByText("Day 1 is Mon, Mar 1, 2027.")).toBeVisible();
  await expect(schedule.getByText("Not scheduled")).toHaveCount(3);
  await assertNoHorizontalScroll(page);
  await schedule.getByRole("button", { name: "Create 3 tasks from scope" }).click();
  await expect(schedule.getByText("Created 3 tasks.")).toBeVisible();
  await expect(schedule.getByRole("button", { name: "All days have tasks" })).toBeDisabled();
  await expect(schedule.getByRole("link", { name: "Set posts" })).toBeVisible();
  await openProjectTab(page, "Tasks");
  await expect(page.getByRole("link", { name: "Day 8: Roof panels" }).first()).toBeVisible();
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("an administrator groups a customer, becomes its account manager and filters the list", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const group = `E2E repeat ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/customers/groups");
  await page.getByRole("textbox", { name: "New group name" }).fill(group);
  await page.getByRole("button", { name: "Add group" }).click();
  await expect(page.getByText(`Group "${group}" added.`)).toBeVisible();

  await page.goto("/admin/customers");
  await page.getByRole("link", { name: "Parker Household (Demo)", exact: true }).click();
  const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: "Account managers and groups" }) });
  await panel.getByText("Change account managers and groups").click();
  await panel.getByLabel("Avery Bennett").check();
  await panel.getByLabel(group).check();
  await panel.getByRole("button", { name: "Save account managers and groups" }).click();
  await expect(panel.getByText("Account managers and groups saved.")).toBeVisible();
  await expect(panel.getByText(/Managed by Avery Bennett\./)).toBeVisible();

  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/admin/customers?manager=me");
  await expect(page.getByRole("link", { name: "Parker Household (Demo)", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Morgan Household (Demo)" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.locator('select[name="group"]').selectOption({ label: group });
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/group=\d+/);
  await expect(page.getByRole("link", { name: "Parker Household (Demo)", exact: true })).toBeVisible();
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("a customer is added with a contact, switched off, imported next to others and deleted", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now() % 1000000, name = `Bayside Homes ${stamp}`, imported = `Imported Homes ${stamp}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/customers");
  await page.getByRole("link", { name: "New customer" }).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="website"]').fill("bayside.example.com");
  await page.locator('select[name="kind"]').selectOption("business");
  await page.locator('textarea[name="service_address"]').fill("12 Bay St\nTampa, FL 33601");
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByRole("link", { name: "bayside.example.com" })).toHaveAttribute("href", "https://bayside.example.com");

  const tabs = page.getByRole("navigation", { name: "Customer pages" });
  await tabs.getByRole("link", { name: "Contacts" }).click();
  await page.getByRole("link", { name: "Add contact" }).click();
  await page.locator('input[name="name"]').fill("Dana Bay");
  await page.locator('input[name="email"]').fill(`dana.${stamp}@example.com`);
  await page.locator('input[name="phone"]').fill("(813) 555-0144");
  await page.getByLabel("Email a link so they choose their own password").check();
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Add contact" }).click();
  await expect(page.getByText("Contact saved.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Customer contacts" }).getByText("Primary")).toBeVisible();
  for (const [tab, heading] of [["Invoices", "Invoices"], ["Projects", "Projects"], ["Tasks", "Tasks"], ["Files", "Add a file or link"], ["Appointments", "Appointments"], ["Map", "Map"]]) {
    await tabs.getByRole("link", { name: tab }).click();
    await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
  }

  // The list finds it by its contact and has the legacy switch.
  await page.goto(`/admin/customers?q=dana.${stamp}`);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row.getByRole("link", { name: "Dana Bay" })).toBeVisible();
  await row.getByRole("switch").uncheck();
  await expect(row).toHaveClass(/row-off/);
  await page.goto("/admin/customers?state=inactive");
  await expect(row).toBeVisible();
  await page.goto(`/admin/customers/contacts?q=dana.${stamp}`);
  await expect(page.getByRole("row").filter({ hasText: "Dana Bay" }).getByText("Off")).toBeVisible();

  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/admin/customers");
  await assertNoHorizontalScroll(page);
  await page.getByRole("link", { name: "Import customers" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "customers.csv", mimeType: "text/csv", buffer: Buffer.from(`Company,Contact name,Email\n${imported},Kim Import,kim.${stamp}@example.com\n${name},Twice,twice.${stamp}@example.com\n`) });
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByText("1 customer is ready to import.")).toBeVisible();
  await expect(page.getByText(/already exists/)).toBeVisible();
  await page.getByRole("button", { name: "Import customers" }).click();
  await expect(page.getByText("Imported 1 customer.")).toBeVisible();
  await assertNoHorizontalScroll(page);

  await page.goto(`/admin/customers?q=${stamp}`);
  await page.getByLabel("Select all").check();
  await page.getByRole("button", { name: "Change selected" }).click();
  await page.getByRole("button", { name: "Delete selected" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator looks at the portal as a customer, can't change anything there, and comes back", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/customers");
  await page.getByRole("link", { name: "Morgan Household (Demo)", exact: true }).click();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "See the portal as this customer" }).click();
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByText(/You see the portal as Jamie Morgan does/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await page.goto("/portal/documents");
  await page.setViewportSize({ width: 375, height: 800 });
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Back to the CRM" }).click();
  await expect(page).toHaveURL(/\/admin\/customers\/\d+$/);
  // Opening a staff page in the middle of a visit also ends it.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "See the portal as this customer" }).click();
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/admin/customers");
  await expect(page).toHaveURL(/\/admin\/customers\/\d+$/);
  await crashes.assertHealthy();
});

test("staff pin a shared note on a project, keep a private one, and delete it", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const title = `Gate code ${Date.now()}`;
  await page.goto("/admin/projects");
  await page.getByRole("link", { name: "Morgan Kitchen Renovation" }).first().click();
  await openProjectTab(page, "Notes");
  const panel = page.getByRole("region", { name: "Notes" });
  const add = async (heading: string, body: string, onlyMe: boolean) => {
    await panel.getByRole("button", { name: "Add a note" }).click();
    await panel.locator('input[name="title"]').fill(heading);
    await panel.locator('textarea[name="body"]').fill(body);
    if (onlyMe) await panel.locator('input[name="private"]').check();
    await panel.getByRole("button", { name: "Save note" }).click();
    await expect(panel.getByRole("heading", { name: heading })).toBeVisible();
  };
  await add(title, "Use the side gate, code 1234.", false);
  await add(`${title} private`, "Only for me.", true);
  const shared = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  const mine = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: `${title} private` }) });
  await expect(mine.getByText("Only you")).toBeVisible();
  await shared.getByRole("button", { name: "Pin" }).click();
  await expect(shared.getByText("Pinned")).toBeVisible();

  await shared.getByRole("button", { name: "Edit" }).click();
  await panel.locator('textarea[name="body"]').fill("Use the front gate, code 9999.");
  await panel.getByRole("button", { name: "Save note" }).click();
  await expect(shared.getByText("Use the front gate, code 9999.")).toBeVisible();
  await expect(shared.getByText("Edited")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  for (const note of [shared, mine]) {
    await note.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog").locator('input[name="confirmation"]').fill("DELETE");
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(note).toHaveCount(0);
  }
  await crashes.assertHealthy();
});

test("a crew member asks for time off on a phone and an administrator approves it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const subject = `E2E dentist ${Date.now() % 100000}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/time-off");
  await page.locator('select[name="leave_type"]').selectOption("medical");
  await page.locator('input[name="subject"]').fill(subject);
  await page.locator('input[name="starts_at"]').fill("2030-03-04T13:00");
  await page.locator('input[name="ends_at"]').fill("2030-03-04T17:00");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("Request sent.")).toBeVisible();
  const mine = page.locator("section").filter({ has: page.getByRole("heading", { name: "My requests" }) });
  await expect(mine.locator("li").filter({ hasText: subject }).getByText("Waiting for approval")).toBeVisible();
  await assertNoHorizontalScroll(page);

  const admin = await browser.newPage();
  await signIn(admin, "staff", accounts.admin);
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto("/admin/time-off");
  const card = admin.locator("li").filter({ hasText: subject });
  await card.locator('input[name="note"]').fill("Feel better");
  await card.getByRole("button", { name: "Approve" }).click();
  const out = admin.locator("section").filter({ has: admin.getByRole("heading", { name: "Who is out" }) });
  await expect(out.locator("li").filter({ hasText: subject }).getByText("Approved", { exact: true })).toBeVisible();
  await admin.close();

  await page.reload();
  await expect(mine.locator("li").filter({ hasText: subject }).getByText(/Approved by .*: Feel better/)).toBeVisible();
  await mine.locator("li").filter({ hasText: subject }).getByRole("button", { name: "Cancel request" }).click();
  await expect(mine.locator("li").filter({ hasText: subject }).getByText("Cancelled")).toBeVisible();
  await crashes.assertHealthy();
});

test("a staff member keeps a daily work log on a phone and the administrator reads it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const title = `E2E bathroom estimate ${Date.now() % 100000}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/work-log");
  await page.locator('input[name="title"]').first().fill(title);
  await page.locator('input[name="minutes"]').first().fill("90");
  await page.getByRole("button", { name: "Add to log" }).click();
  await expect(page.getByText("Added to your log.")).toBeVisible();
  const entry = page.locator("li").filter({ hasText: title });
  await expect(entry.getByText(/1 h 30 min/)).toBeVisible();
  await assertNoHorizontalScroll(page);

  await entry.locator("summary").click();
  await entry.locator('input[name="minutes"]').fill("120");
  await entry.getByRole("button", { name: "Save entry" }).click();
  await expect(page.locator("li").filter({ hasText: title }).getByText(/2 h/).first()).toBeVisible();

  const admin = await browser.newPage();
  await signIn(admin, "staff", accounts.admin);
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto("/admin/work-log?person=all");
  await expect(admin.locator("li").filter({ hasText: title }).getByText(/Jordan Ellis/)).toBeVisible();
  await admin.close();
  await crashes.assertHealthy();
});

test("a staff member keeps a private to-do list on a phone and drags items on the board", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now() % 100000;
  const tile = `E2E order tile ${stamp}`;
  const call = `E2E call inspector ${stamp}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/todos");
  await expect(page.getByRole("heading", { name: "My to-do list" })).toBeVisible();
  for (const body of [tile, call]) {
    await page.locator('input[name="body"]').fill(body);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("region", { name: /^To do/ }).getByText(body)).toBeVisible();
  }
  await assertNoHorizontalScroll(page);

  await page.getByLabel(`Move "${tile}" to another column`).selectOption("doing");
  await expect(page.getByRole("region", { name: /^In progress/ }).getByText(tile)).toBeVisible();
  await page.getByLabel(`Mark "${tile}" as done`).click();
  await expect(page.getByRole("region", { name: /^Done/ }).getByText(tile)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: /^Done/ }).getByText(tile)).toBeVisible();

  await page.getByRole("button", { name: `Edit "${call}"` }).click();
  await page.locator('input[name="body"]').last().fill(`${call} about the permit`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(`${call} about the permit`)).toBeVisible();

  await page.goto("/admin/todos?view=list");
  await expect(page.getByRole("link", { name: "List" })).toHaveAttribute("aria-current", "page");
  await assertNoHorizontalScroll(page);

  // On a wide screen, drag the finished item back to In progress.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin/todos");
  await page.locator(".todo-body", { hasText: tile }).dragTo(page.getByRole("region", { name: /^In progress/ }).locator(".board-empty"));
  await expect(page.getByRole("region", { name: /^In progress/ }).getByText(tile)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: /^In progress/ }).getByText(tile)).toBeVisible();

  // The list is private: the administrator doesn't see it.
  const admin = await browser.newPage();
  await signIn(admin, "staff", accounts.admin);
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto("/admin/todos");
  await expect(admin.getByRole("heading", { name: "My to-do list" })).toBeVisible();
  await expect(admin.getByText(tile)).toHaveCount(0);
  await admin.close();

  const item = page.getByRole("listitem").filter({ hasText: tile });
  await item.getByRole("button", { name: "Delete item" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.locator("dialog").getByRole("button", { name: /Delete/ }).click();
  await expect(page.getByText(tile)).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a staff member keeps personal notes on a phone that nobody else sees", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const title = `E2E snippet ${Date.now() % 100000}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/notes");
  await expect(page.getByRole("heading", { name: "Notes", exact: true })).toBeVisible();
  await assertNoHorizontalScroll(page);
  await page.getByRole("link", { name: "New note" }).click();
  await expect(page.locator('select[name="source"]')).toHaveValue("personal_note");
  await expect(page.locator('input[name="private"]')).toHaveCount(0);
  await page.locator('input[name="title"]').fill(title);
  await page.getByRole("textbox", { name: "Note", exact: true }).fill("Ask the supplier about the blue shingles");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.locator(".note-sheet")).toContainText("Ask the supplier about the blue shingles");
  await assertNoHorizontalScroll(page);
  const address = page.url().split("?")[0];

  const admin = await browser.newPage();
  await signIn(admin, "staff", accounts.admin);
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto(`/admin/notes?q=${encodeURIComponent(title)}`);
  await expect(admin.getByRole("heading", { name: "No notes match" })).toBeVisible();
  await expect(admin.getByText(title)).toHaveCount(0);
  await admin.goto(address);
  await expect(admin.getByText(title)).toHaveCount(0);
  await admin.close();

  await page.getByRole("button", { name: "Delete" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.locator("dialog").getByRole("button", { name: /Delete/ }).click();
  await expect(page).toHaveURL(/\/admin\/notes\?saved=deleted/);
  await expect(page.getByText(title)).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a note keeps its colors, sizes, alignment and table, and a private one stays with its author", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/notes/new");
  await page.locator('select[name="source"]').selectOption({ label: "CRM notes" });
  await expect(page.locator('input[name="private"]')).toHaveCount(1);
  await page.locator('select[name="type"]').selectOption({ label: "Private" });
  await expect(page.locator('input[name="private"]')).toHaveCount(0);
  await page.locator('input[name="title"]').fill(`E2E look ${Date.now() % 100000}`);
  const text = page.getByRole("textbox", { name: "Note", exact: true });
  await text.click();
  await page.keyboard.type("Big roof");
  await page.keyboard.press("ControlOrMeta+A");
  await page.getByRole("combobox", { name: "Text size" }).selectOption("18");
  await page.getByLabel("Text color", { exact: true }).click();
  await page.getByRole("button", { name: "Text color #c0392b" }).click();
  await page.getByRole("button", { name: "Center", exact: true }).click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.getByLabel("Table", { exact: true }).click();
  await page.getByRole("button", { name: "Insert table, 2 rows × 2 columns" }).click();
  await text.locator("td").first().click();
  await page.keyboard.type("North side");
  await page.getByLabel("Table", { exact: true }).click();
  await page.getByRole("button", { name: "Add a row below" }).click();
  await page.getByRole("button", { name: "Save note" }).click();

  const sheet = page.locator(".note-sheet");
  await expect(sheet.locator("tr")).toHaveCount(3);
  await expect(sheet.locator("td").first()).toHaveText("North side");
  const words = sheet.getByText("Big roof");
  await expect(words).toHaveCSS("color", "rgb(192, 57, 43)");
  await expect(words).toHaveCSS("font-size", "24px");
  await expect(words).toHaveCSS("text-align", "center");
  await crashes.assertHealthy();
});

test("a note about a customer is written, found, changed, shared by link and exported like in the old module", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const title = `E2E agreed ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/notes/new");
  await page.locator('select[name="source"]').selectOption("customer");
  await page.getByRole("combobox", { name: /^Related record/ }).fill("a");
  await page.locator(".party-list [role=option]").first().click();
  const customer = await page.locator(".party-chosen strong").innerText();
  await page.locator('select[name="priority"]').selectOption("urgent");
  await page.locator('select[name="color"]').selectOption("#F96302");
  await page.locator('input[name="title"]').fill(title);
  await page.getByRole("textbox", { name: "Note", exact: true }).fill("White gutters, no downspout at the porch");
  await page.locator('input[name="files"]').setInputFiles({ name: "gutters.txt", mimeType: "text/plain", buffer: Buffer.from("White") });
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.locator(".note-facts")).toContainText(customer);
  await expect(page.getByRole("link", { name: "gutters.txt" })).toBeVisible();

  // In the list, with the whole text over it.
  await page.goto(`/admin/notes?source=customer&priority=urgent&q=${encodeURIComponent(title)}`);
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("Urgent");
  await row.getByRole("button", { name: /White gutters/ }).click();
  await expect(page.locator("dialog[open]")).toContainText("no downspout at the porch");
  await page.locator("dialog[open]").getByRole("button", { name: "Close" }).click();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("link", { name: "Excel" }).click();
  expect((await file).suggestedFilename()).toMatch(/\.xlsx$/);

  // Somebody without an account reads it with the link, until sharing stops.
  await row.getByRole("button", { name: "Share" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Create the link" }).click();
  const link = await page.locator("dialog[open]").getByLabel("Link", { exact: true }).inputValue();
  const outside = await browser.newContext();
  const visitor = await outside.newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: title })).toBeVisible();
  await expect(visitor.getByText(customer)).toHaveCount(0);
  await page.locator("dialog[open]").getByRole("button", { name: "Stop sharing" }).click();
  await expect(page.locator("dialog[open]").getByRole("button", { name: "Create the link" })).toBeVisible();
  expect((await visitor.goto(link))?.status()).toBe(404);
  await outside.close();
  await page.locator("dialog[open]").getByRole("button", { name: "Cancel" }).click();

  await row.getByRole("link", { name: "Edit" }).click();
  await page.locator('select[name="priority"]').selectOption("low");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.locator(".note-facts")).toContainText("Low");
  await page.goto(`/admin/notes?q=${encodeURIComponent(title)}`);
  await page.getByRole("checkbox", { name: new RegExp(title) }).check();
  await page.getByRole("button", { name: "Delete selected" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.locator("dialog[open]").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No notes match" })).toBeVisible();
  await crashes.assertHealthy();
});

test("a staff member picks and orders their overview widgets on a phone", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.bookkeeper);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Recent leads" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Unpaid invoices" })).toBeVisible();
  await expect(page.getByRole("region", { name: "My to-dos" })).toBeVisible();

  await page.getByRole("link", { name: "Customize" }).click();
  const picker = page.getByRole("region", { name: "Customize your overview" });
  await expect(picker).toBeVisible();
  await picker.getByRole("checkbox", { name: "Recent leads" }).uncheck();
  for (let step = 0; step < 3; step += 1) await picker.getByRole("button", { name: "Move Unpaid invoices up" }).click();
  await assertNoHorizontalScroll(page);
  await picker.getByRole("button", { name: "Save layout" }).click();
  await expect(picker.getByText("Your overview is saved.")).toBeVisible();
  await picker.getByRole("link", { name: "Done" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Recent leads" })).toHaveCount(0);
  const order = await page.locator(".dash-grid .dash-widget").evaluateAll((panels) => panels.map((panel) => panel.getAttribute("aria-label")));
  expect(order.indexOf("Unpaid invoices")).toBeLessThan(order.indexOf("My to-dos"));
  await assertNoHorizontalScroll(page);

  await page.goto("/admin?customize=1");
  await page.getByRole("button", { name: "Reset to standard" }).click();
  await expect(page.getByText("Back to the standard overview.")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Recent leads" })).toBeVisible();
  await crashes.assertHealthy();
});

test("a sales manager checks and imports price list items from a CSV on a phone", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E siding repair ${Date.now() % 100000}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/sales/items");
  await page.getByRole("link", { name: "Import from a file" }).click();
  await expect(page.getByRole("heading", { name: "Import price list items" })).toBeVisible();
  const csv = { name: "items.csv", mimeType: "text/csv", buffer: Buffer.from(`Description,Rate,Unit,Group\n${name},"1,200.00",Job,E2E Siding\n,5,,\n`) };
  await page.locator('input[name="file"]').setInputFiles(csv);
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByText("Ready: 1 new item, 0 updates.")).toBeVisible();
  await expect(page.getByText(/Row 3: The description is empty/)).toBeVisible();
  await assertNoHorizontalScroll(page);
  await page.locator('input[name="file"]').setInputFiles(csv);
  await page.getByRole("button", { name: "Import items" }).click();
  await expect(page.getByText("Imported 1 new item and updated 0 items.")).toBeVisible();
  await page.goto(`/admin/sales/items?q=${encodeURIComponent(name)}`);
  await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByText("$1,200.00").first()).toBeVisible();
  await crashes.assertHealthy();
});

test("a staff member keeps world clocks for the cities they work with", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  const clocks = page.getByRole("region", { name: "World clocks" });
  await expect(clocks.locator(".clock-city", { hasText: "New York" })).toBeVisible();
  await expect(clocks.getByText(/\d{1,2}:\d{2}\s?[AP]M/).first()).toBeVisible();
  await clocks.getByRole("button", { name: "Change cities" }).click();
  await clocks.getByRole("button", { name: "Add a city" }).click();
  await clocks.getByLabel("City 3").selectOption("Asia/Dhaka");
  await clocks.getByRole("button", { name: "Remove Los Angeles" }).click();
  await clocks.getByRole("button", { name: "Save clocks" }).click();
  await expect(clocks.locator(".clock-city", { hasText: "Dhaka" })).toBeVisible();
  await expect(clocks.locator(".clock-city", { hasText: "Los Angeles" })).toHaveCount(0);
  await assertNoHorizontalScroll(page);
  await page.reload();
  await expect(page.getByRole("region", { name: "World clocks" }).locator(".clock-city", { hasText: "Dhaka" })).toBeVisible();
  await page.getByRole("region", { name: "World clocks" }).getByRole("button", { name: "Change cities" }).click();
  await page.getByRole("region", { name: "World clocks" }).getByRole("button", { name: "Use the standard clocks" }).click();
  await expect(page.getByRole("region", { name: "World clocks" }).locator(".clock-city", { hasText: "Los Angeles" })).toBeVisible();
  await crashes.assertHealthy();
});

test("staff work out materials with the calculators and add the result to an estimate", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/calculators");
  await page.getByText("Concrete", { exact: true }).click();
  await page.locator('input[name="calc_length"]').fill("12");
  await page.locator('input[name="calc_width"]').fill("10");
  await expect(page.locator(".calc-headline")).toContainText("1.56 cu yd");
  await expect(page.getByText("Or 70 bags of 80 lb mix")).toBeVisible();
  await page.getByText("Roofing", { exact: true }).click();
  await page.locator('input[name="calc_footprint"]').fill("2,000");
  await expect(page.locator(".calc-headline")).toContainText("24.6 squares");
  await expect(page.getByText(/About 74 bundles/)).toBeVisible();
  await page.locator('input[name="calc_pitch"]').fill("six");
  await expect(page.getByText("Pitch (rise per 12 in) must be a number like 12 or 12.5.")).toBeVisible();
  await assertNoHorizontalScroll(page);

  await page.goto("/admin/sales/new");
  await chooseCustomer(page, "Morgan");
  await page.getByRole("button", { name: "Calculators" }).click();
  const dialog = page.getByRole("dialog", { name: "Calculators" });
  await dialog.getByText("Paint", { exact: true }).click();
  await dialog.locator('input[name="calc_perimeter"]').fill("48");
  await expect(dialog.locator(".calc-headline")).toContainText("2 gallons");
  await dialog.getByRole("button", { name: "Add as a line" }).click();
  await expect(dialog.getByText(/Added 2 gallons/)).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.locator('input[name="description"]').first()).toHaveValue("Paint: 333 sq ft of wall, 2 coats (gal)");
  await expect(page.locator('input[name="quantity"]').first()).toHaveValue("2");
  await expect(page.locator('input[name="price"]').first()).toHaveValue("");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("an administrator adds a custom field, staff fill it in on a phone and the customer sees it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now() % 100000;
  const shared = `E2E parcel ${stamp}`;
  const internal = `E2E lockbox ${stamp}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/custom-fields");
  for (const [name, forCustomer] of [[shared, true], [internal, false]] as const) {
    await page.locator('input[name="name"]').first().fill(name);
    await page.locator('select[name="record_type"]').selectOption("project");
    if (forCustomer) await page.locator('input[name="customer_visible"]').first().check();
    await page.getByRole("button", { name: "Add field" }).click();
    await expect(page.getByText(`"${name}" added.`)).toBeVisible();
  }
  await assertNoHorizontalScroll(page);

  await page.goto("/admin/projects");
  await page.getByRole("link", { name: "Morgan Kitchen Renovation" }).first().click();
  const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: "More details" }) });
  await panel.getByRole("button", { name: "Edit details" }).click();
  await panel.getByLabel(shared).fill("https://county.example/parcel/12-34");
  await panel.getByLabel(internal).fill("Code 4455");
  await panel.getByRole("button", { name: "Save details" }).click();
  await expect(panel.getByText("Details saved.")).toBeVisible();
  await expect(panel.getByRole("link", { name: "https://county.example/parcel/12-34" })).toBeVisible();
  await expect(panel.getByText("Code 4455")).toBeVisible();
  await assertNoHorizontalScroll(page);
  const project = page.url().match(/projects\/(\d+)/)![1];

  const customer = await browser.newPage();
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  await customer.goto(`/portal/projects/${project}`);
  await expect(customer.getByText(shared)).toBeVisible();
  await expect(customer.getByRole("link", { name: "https://county.example/parcel/12-34" })).toBeVisible();
  await expect(customer.getByText(internal)).toHaveCount(0);
  await customer.close();
  await crashes.assertHealthy();
});

test("staff tag a project on a phone and filter the project list by that tag", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const tag = `E2E roof ${Date.now() % 100000}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/projects");
  await page.getByRole("link", { name: "Morgan Kitchen Renovation" }).first().click();
  const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: "Tags", exact: true }) });
  await panel.getByRole("button", { name: "Edit tags" }).click();
  await panel.locator('input[name="tags"]').fill(`${tag}, ${tag.toUpperCase()}`);
  await panel.getByRole("button", { name: "Save tags" }).click();
  await expect(panel.getByText("Tags saved.")).toBeVisible();
  await assertNoHorizontalScroll(page);
  await panel.getByRole("link", { name: tag, exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/projects\?tag=/);
  await expect(page.locator('select[name="tag"]')).toHaveValue(tag);
  await expect(page.getByRole("link", { name: "Morgan Kitchen Renovation", exact: true })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(2);
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("a lead's history shows who added it and each status change, on a phone", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E history ${Date.now() % 100000}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/leads/new");
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="name"]').press("Enter");
  await expect(page).toHaveURL(/\/admin\/leads\?created=1$/);
  await page.goto(`/admin/leads?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name }).first().click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.getByRole("link", { name: "Activity", exact: true }).click();
  const history = page.locator("section#history");
  await expect(history.getByText("Created the lead")).toBeVisible();
  await page.locator('select[name="status"]').selectOption("contacted");
  await expect(history.getByText("Changed the status from New to Contacted")).toBeVisible();
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("an administrator rewords the ticket email on a phone, previews it and goes back to the standard wording", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/email-templates");
  await assertNoHorizontalScroll(page);
  await page.getByRole("link", { name: /Ticket answered/ }).click();
  await expect(page).toHaveURL(/\/admin\/email-templates\/ticket\.answered$/);
  await page.locator('textarea[name="body"]').fill("Hi {contact_name},\n\nWe answered: {reply}\n\n{button}\n\nThe {nope} team");
  await page.getByRole("button", { name: "Save wording" }).click();
  await expect(page.getByText("This email has no {nope}.", { exact: false }).first()).toBeVisible();
  await page.locator('textarea[name="body"]').fill("Hi {contact_name},\n\nWe answered: {reply}\n\n{button}\n\nThe support team");
  await page.getByRole("button", { name: "Preview" }).click();
  const preview = page.locator("section").filter({ has: page.getByRole("heading", { name: "Preview with sample details" }) });
  await expect(preview.getByText("Hi Jordan Lee,")).toBeVisible();
  await expect(preview.getByText("We answered: We can come on Tuesday morning. Does 9 AM work?")).toBeVisible();
  await page.getByRole("button", { name: "Save wording" }).click();
  await expect(page.getByText("Saved. The next email of this kind uses this wording.")).toBeVisible();
  await assertNoHorizontalScroll(page);

  await page.goto("/admin/email-templates");
  await expect(page.getByRole("link", { name: /Ticket answered/ }).getByText("Changed")).toBeVisible();
  await page.getByRole("link", { name: /Ticket answered/ }).click();
  await page.getByRole("button", { name: "Reset to standard wording" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.locator("dialog").getByRole("button", { name: "Reset" }).click();
  await expect(page.getByText("Back to the standard wording.")).toBeVisible();
  await expect(page.locator('textarea[name="body"]')).toHaveValue(/Our support team replied to your ticket:/);

  // The Spanish wording, for contacts whose portal language is Spanish, is edited on its own.
  await page.getByRole("navigation", { name: "Email language" }).getByRole("link", { name: "Spanish" }).click();
  await expect(page).toHaveURL(/ticket\.answered\?lang=es$/);
  await expect(page.locator('textarea[name="body"]')).toHaveValue(/Nuestro equipo de soporte respondió a su solicitud:/);
  await page.locator('textarea[name="body"]').fill("Hola, {contact_name}:\n\nRespondimos: {reply}\n\n{button}");
  await page.getByRole("button", { name: "Save wording" }).click();
  await expect(page.getByText("Saved. The next email of this kind uses this wording.")).toBeVisible();
  await expect(page).toHaveURL(/lang=es/);
  await assertNoHorizontalScroll(page);
  await page.goto("/admin/email-templates");
  const ticket = page.getByRole("link", { name: /Ticket answered/ });
  await expect(ticket.getByText("Spanish changed")).toBeVisible();
  await expect(ticket.getByText("Changed", { exact: true })).toHaveCount(0);
  await page.goto("/admin/email-templates/ticket.answered?lang=es");
  await page.getByRole("button", { name: "Reset to standard wording" }).click();
  await page.locator('dialog input[name="confirmation"]').fill("DELETE");
  await page.locator("dialog").getByRole("button", { name: "Reset" }).click();
  await expect(page.getByText("Back to the standard wording.")).toBeVisible();
  await expect(page.locator('textarea[name="body"]')).toHaveValue(/Nuestro equipo de soporte/);
  await crashes.assertHealthy();
});

test("an administrator opens the booking page, a visitor books a time on a phone and staff confirm it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  const service = `E2E consultation ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/calendar");
  await page.getByRole("link", { name: "Booking page" }).click();
  await expect(page).toHaveURL(/\/admin\/calendar\/booking$/);
  const settings = page.locator("section").filter({ has: page.getByRole("heading", { name: "Page", exact: true }) });
  await settings.locator('input[name="is_enabled"]').check();
  await settings.locator('textarea[name="intro"]').fill("Pick a time that suits you.");
  await settings.getByRole("button", { name: "Save settings" }).click();
  await expect(settings.getByText("Booking page settings saved.")).toBeVisible();

  const hours = page.locator("section").filter({ has: page.getByRole("heading", { name: "Company hours" }) });
  for (const day of [1, 2, 3, 4, 5, 6, 7]) {
    await hours.locator(`input[name="open_${day}"]`).check();
    await hours.locator(`input[name="opens_${day}"]`).fill("06:00");
    await hours.locator(`input[name="closes_${day}"]`).fill("22:00");
  }
  await hours.getByRole("button", { name: "Save hours" }).click();
  await expect(hours.getByText("Hours saved.")).toBeVisible();

  const services = page.locator("section").filter({ has: page.getByRole("heading", { name: "Services" }) });
  await services.getByText("Add a service").click();
  const add = services.locator("details").filter({ hasText: "Add a service" });
  await add.locator('input[name="name"]').fill(service);
  await add.locator('input[name="price"]').fill("150");
  await add.locator('input[name="staff_ids"]').first().check();
  await add.getByRole("button", { name: "Add service" }).click();
  await expect(services.locator("summary").filter({ hasText: service })).toBeVisible();

  const visitor = await browser.newPage({ viewport: { width: 375, height: 800 } });
  const visitorCrashes = watchForCrashes(visitor);
  await visitor.goto("/book-appointment");
  await expect(visitor).toHaveURL(/\/forms\/booking$/);
  await expect(visitor.getByText("Pick a time that suits you.")).toBeVisible();
  await visitor.getByRole("link", { name: new RegExp(service) }).click();
  await expect(visitor.getByRole("heading", { name: new RegExp(`${service} with`) })).toBeVisible();
  await visitor.locator(".booking-time span").first().click();
  await visitor.locator('input[name="name"]').fill("Vera Visitor");
  await visitor.locator('input[name="email"]').fill(`vera${Date.now() % 100000}@example.test`);
  await visitor.locator('input[name="phone"]').fill("555-0199");
  await assertNoHorizontalScroll(visitor);
  await visitor.getByRole("button", { name: "Request this time" }).click();
  await expect(visitor).toHaveURL(/\/booking\/[A-Za-z0-9]{40}\?sent=1$/);
  await expect(visitor.getByText("Requested. We'll email you once the team confirms it.")).toBeVisible();

  await page.goto("/admin/calendar");
  await page.locator(".notice").getByRole("link", { name: new RegExp(`${service} – Vera Visitor`) }).first().click();
  const card = page.locator(".appointment-card");
  await expect(card.getByText("Waiting for confirmation")).toBeVisible();
  await expect(card.getByText("555-0199")).toBeVisible();
  await card.locator('textarea[name="note"]').fill("Park in the driveway.");
  await card.getByRole("button", { name: "Confirm" }).click();
  await expect(card.locator(".pill").filter({ hasText: "Scheduled" })).toBeVisible();

  await visitor.reload();
  await expect(visitor.getByText("Confirmed.", { exact: true })).toBeVisible();
  await visitor.getByText("Cancel this booking").click();
  await visitor.locator('textarea[name="reason"]').fill("Plans changed");
  await visitor.getByRole("button", { name: "Cancel booking" }).click();
  await expect(visitor.getByText("Cancelled.", { exact: true })).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Book another time" })).toBeVisible();
  await visitorCrashes.assertHealthy();
  await visitor.close();
  await crashes.assertHealthy();
});

test("staff add a shared calendar event that colleagues see, then edit and delete it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const next = new Date();
  next.setUTCMonth(next.getUTCMonth() + 1, 15);
  const day = next.toISOString().slice(0, 10);
  const title = `Office closed ${Date.now() % 100000}`;
  await page.goto(`/admin/calendar/events/new?date=${day}`);
  await page.locator('input[name="title"]').fill(title);
  await page.locator('input[name="starts_at"]').fill(`${day}T08:00`);
  await page.locator('input[name="ends_at"]').fill(`${day}T17:00`);
  await page.getByText("Green", { exact: true }).click();
  await page.locator('input[name="is_public"]').check();
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Add event" }).click();
  await expect(page.getByText("Event added.")).toBeVisible();
  const card = page.locator(".event-card");
  await expect(card.getByRole("heading", { name: title })).toBeVisible();
  await expect(card.getByText("Everyone on the team sees it")).toBeVisible();
  await assertNoHorizontalScroll(page);

  const colleague = await browser.newPage();
  await signIn(colleague, "staff", accounts.staff);
  await expect(colleague).toHaveURL(/\/admin$/);
  await colleague.goto(`/admin/calendar?day=${day}`);
  await colleague.getByRole("list", { name: "Events" }).getByRole("link", { name: new RegExp(title) }).click();
  await expect(colleague.locator(".event-card").getByRole("link", { name: "Edit event" })).toHaveCount(0);
  await colleague.close();

  await card.getByRole("link", { name: "Edit event" }).click();
  await page.locator('input[name="title"]').fill(`${title} (storm)`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Event saved.")).toBeVisible();
  await page.locator(".event-card").getByRole("link", { name: "Edit event" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this event?" });
  await dialog.locator('input[name="confirmation"]').fill("DELETE");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Event deleted.")).toBeVisible();
  await expect(page.getByText(`${title} (storm)`)).toHaveCount(0);
  await crashes.assertHealthy();
});

test("staff and the customer read an account statement for a chosen period", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/customers");
  await page.getByRole("link", { name: "Parker Household (Demo)", exact: true }).click();
  await page.getByRole("navigation", { name: "Customer pages" }).getByRole("link", { name: "Statement" }).click();
  await expect(page.getByRole("heading", { name: "Statement for Parker Household (Demo)" })).toBeVisible();
  const from = new Date();
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  await page.locator('input[name="from"]').fill(from.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/\?tab=statement&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/);
  const table = page.getByRole("region", { name: /Statement lines/ });
  await expect(table.getByRole("link", { name: /Exterior paint|Invoice/ }).first()).toBeVisible();
  await expect(page.getByText(/Balance due on/)).toBeVisible();
  await assertNoHorizontalScroll(page);

  const customer = await browser.newPage({ viewport: { width: 375, height: 800 } });
  const customerCrashes = watchForCrashes(customer);
  await signIn(customer, "customer", accounts.customer);
  await expect(customer).toHaveURL(/\/portal$/);
  await customer.goto("/portal/documents");
  await customer.getByRole("link", { name: "Account statement" }).click();
  await expect(customer.getByRole("heading", { name: "Statement for Morgan Household (Demo)" })).toBeVisible();
  await assertNoHorizontalScroll(customer);
  await customerCrashes.assertHealthy();
  await customer.close();
  await crashes.assertHealthy();
});

test("staff ask for a fixed down payment today and add an adjustment", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/sales/new");
  await chooseCustomer(page, "Morgan");
  await page.getByRole("radio", { name: "Invoice" }).check({ force: true });
  await page.locator('input[name="title"]').fill("E2E roof replacement");
  await page.locator('input[name="description"]').fill("Roof");
  await page.locator('input[name="price"]').fill("10000");
  await page.locator('input[name="adjustment"]').fill("-0.50");
  await expect(page.locator(".sales-totals")).toContainText("Adjustment");
  await expect(page.locator(".sales-totals")).toContainText("$9,999.50");
  await page.locator('input[name="split"]').check();
  await page.getByRole("button", { name: "Down payment today, then 50/50" }).click();
  await page.locator('input[name="schedule_percent"]').first().fill("2500");
  await expect(page.getByLabel("Instalment 1 amount")).toContainText("$2,500.00");
  await expect(page.getByLabel("Instalment 2 amount")).toContainText("$3,749.75");
  await expect(page.getByText(/Percentages share the remaining \$7,499\.50 and add up to 100%\./)).toBeVisible();
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+$/);
  await expect(page.getByRole("row", { name: /Down payment/ })).toContainText("$2,500.00");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.locator(".sales-totals").getByText("Due now")).toBeVisible();
  await expect(page.locator(".sales-totals")).toContainText("$2,500.00");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("staff add their personal details and HR sees them on the team page", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/profile");
  await expect(page.getByRole("heading", { name: "Personal details" })).toBeVisible();
  await page.locator('input[name="birth_date"]').fill("1990-04-12");
  await page.locator('select[name="marital_status"]').selectOption("married");
  await page.getByRole("button", { name: "Add a child" }).click();
  await page.locator('input[name="child_name"]').fill("Joselin");
  await page.locator('input[name="child_birth_date"]').fill("2023-02-10");
  await page.locator('input[name="facebook_url"]').fill("https://example.test/not-facebook");
  await page.getByRole("button", { name: "Update personal details" }).click();
  await expect(page.getByText(/Enter a Facebook profile address/).first()).toBeVisible();
  await page.locator('input[name="facebook_url"]').fill("facebook.com/e2e.staff");
  await page.getByRole("button", { name: "Update personal details" }).click();
  await expect(page.getByText("Personal details saved.")).toBeVisible();
  await page.reload();
  await expect(page.locator('input[name="child_name"]')).toHaveValue("Joselin");
  await expect(page.getByRole("link", { name: "Open profile" })).toHaveAttribute("href", "https://facebook.com/e2e.staff");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();

  const admin = await browser.newPage();
  await signIn(admin, "staff", accounts.admin);
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto("/admin/team");
  await admin.getByRole("link", { name: /Jordan Ellis/ }).first().click();
  await expect(admin.locator('select[name="marital_status"]')).toHaveValue("married");
  await expect(admin.locator('input[name="child_name"]')).toHaveValue("Joselin");
});

test("an administrator shows the brand and tagline on one line on the sign-in page", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/appearance");
  await page.locator('input[name="brand_tagline"]').fill("Roofing & Remodeling");
  await page.getByText("One line", { exact: true }).click();
  await expect(page.locator(".brand.one-line").first()).toContainText("Smart Choice Roofing & Remodeling");
  await page.getByRole("button", { name: "Publish appearance" }).click();
  await expect(page.getByText("Appearance published.")).toBeVisible();

  const visitor = await browser.newPage({ viewport: { width: 375, height: 800 } });
  await visitor.goto("/sign-in");
  const powered = visitor.locator(".sign-in-powered");
  await expect(powered).toContainText("Powered by SmartChoice");
  await expect(powered.getByRole("link", { name: /SmartChoice/ })).toHaveAttribute("href", "https://justsmartchoice.com");
  const brand = visitor.locator(".brand.one-line:visible").first();
  await expect(brand).toContainText("Smart Choice Roofing & Remodeling");
  const box = await brand.locator("strong").boundingBox();
  expect(box?.height ?? 99).toBeLessThan(30);
  await visitor.close();

  // Back to the standard brand, so other checks see the defaults.
  await page.reload();
  await page.locator('input[name="brand_tagline"]').fill("Contractors USA");
  await page.getByText("Two lines", { exact: true }).click();
  await page.getByRole("button", { name: "Publish appearance" }).click();
  await expect(page.getByText("Appearance published.")).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator sets the logo and the allowed file types", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

  await page.goto("/admin/appearance");
  await page.locator('input[name="logo_file"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  // A picture chosen by mistake comes off again with its × before anything is published.
  const background = page.locator('input[name="background_file"]');
  await background.setInputFiles({ name: "wrong picture.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Remove wrong picture.png" }).click();
  await expect(page.getByText("wrong picture.png", { exact: true })).toHaveCount(0);
  expect(await background.evaluate((input: HTMLInputElement) => input.files?.length)).toBe(0);
  await page.getByRole("button", { name: "Publish appearance" }).click();
  await expect(page.getByText("Appearance published.")).toBeVisible();
  await page.reload();
  await expect(page.locator(".brand-logo img").first()).toBeVisible();
  // The logo also heads contracts (there is no separate contract logo here, so the main one is used).
  await page.goto("/admin/contracts/new");
  await page.getByRole("tab", { name: "Content" }).click();
  await expect(page.locator(".agreement-logo img")).toBeVisible();
  await page.goto("/admin/appearance");
  // The picture in use shows under its own field, with Remove beside it.
  await expect(page.locator('[data-published="logo"]')).toContainText("In use now");
  await page.locator('[data-published="logo"]').getByRole("button", { name: "Remove" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove logo?" });
  await dialog.locator('input[name="confirmation"]').fill("DELETE");
  await dialog.getByRole("button", { name: "Remove image" }).click();
  await expect(page.locator('[data-published="logo"]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".brand-logo")).toHaveCount(0);

  await page.goto("/admin/upload-types");
  await expect(page.getByRole("heading", { name: "File uploads" })).toBeVisible();
  const zip = page.getByRole("checkbox", { name: ".zip" });
  await expect(zip).not.toBeChecked();
  await zip.check();
  await page.getByRole("button", { name: "Save file types" }).click();
  await expect(page.getByText("File types saved.")).toBeVisible();
  await page.goto("/admin/support/new");
  await expect(page.locator('input[type="file"][name="attachments"]')).toHaveAttribute("accept", /\.zip/);
  await expect(page.getByText(/or ZIP, up to 10 MB\./)).toBeVisible();
  await page.goto("/admin/upload-types");
  await page.getByRole("checkbox", { name: ".zip" }).uncheck();
  await page.getByRole("button", { name: "Save file types" }).click();
  await expect(page.getByText("File types saved.")).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator sets the PDF layout and PDFs come out on A4 with the footer", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/sales/settings");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Save PDF layout" }) });
  await form.locator('select[name="paper"]').selectOption("a4");
  await form.locator('select[name="signing_record"]').selectOption("bottom");
  await form.locator('input[name="heading_color"]').fill("not a colour");
  // The browser holds back a colour that isn't #RRGGBB.
  expect(await form.locator('input[name="heading_color"]').evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
  await form.locator('input[name="heading_color"]').fill("#1F6F43");
  await form.locator('textarea[name="footer"]').fill("Licensed and insured · Thank you for your business");
  await form.getByRole("button", { name: "Save PDF layout" }).click();
  await expect(form.getByText("PDF layout saved.")).toBeVisible();
  await page.reload();
  await expect(form.locator('select[name="paper"]')).toHaveValue("a4");
  await expect(form.locator('input[name="heading_color"]')).toHaveValue("#1f6f43");
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalScroll(page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // An invoice PDF is now A4 (595 × 842 points).
  await page.goto("/admin/invoices");
  await page.locator("tbody th a").first().click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+$/);
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  const pdf = await page.request.get(await page.getByRole("link", { name: "Download PDF" }).getAttribute("href") ?? "");
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).toString("latin1")).toContain("/MediaBox [0.000 0.000 595.280 841.890]");

  // Put the defaults back for the other checks.
  await page.goto("/admin/sales/settings");
  await form.locator('select[name="paper"]').selectOption("letter");
  await form.locator('select[name="signing_record"]').selectOption("top");
  await form.getByRole("button", { name: "Use the brand colour" }).click();
  await form.locator('textarea[name="footer"]').fill("");
  await form.getByRole("button", { name: "Save PDF layout" }).click();
  await expect(form.getByText("PDF layout saved.")).toBeVisible();
  await crashes.assertHealthy();
});

test("staff share files from a public media folder, rename and move them from the right-click menu", async ({ page, browser, context }) => {
  const crashes = watchForCrashes(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const folderName = `E2E brand ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.staff);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("navigation", { name: "Staff navigation" }).getByRole("button", { name: "Files and guides" }).click();
  await page.getByRole("navigation", { name: "Staff navigation" }).getByRole("link", { name: "Media" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Media" })).toBeVisible();

  await page.getByRole("button", { name: "New folder" }).click();
  const create = page.getByRole("dialog", { name: "New folder" });
  await create.locator('input[name="name"]').fill(folderName);
  await create.getByText("Public links").click();
  await create.getByRole("button", { name: "Add folder" }).click();
  await expect(create).toHaveCount(0);
  await page.getByRole("link", { name: new RegExp(folderName) }).click();
  await expect(page.getByRole("heading", { level: 1, name: folderName })).toBeVisible();
  await expect(page.locator(".media-folder-note")).toContainText("Public links");

  await page.locator('.media-actions input[type="file"]').setInputFiles([
    { name: "logo mark.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64") },
    { name: "brochure.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e") },
  ]);
  await expect(page.getByText("2 files uploaded.").first()).toBeVisible();
  const logo = page.locator(".media-tile").filter({ hasText: "logo mark.png" });
  await expect(logo.locator("img")).toBeVisible();

  // Right-click opens the menu: rename keeps the file type.
  await logo.click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Rename…" }).click();
  const rename = page.getByRole("dialog", { name: /Rename/ });
  await rename.locator('input[name="name"]').fill("Smart Choice logo");
  await rename.getByRole("button", { name: "Rename" }).click();
  const renamed = page.locator(".media-tile").filter({ hasText: "Smart Choice logo.png" });
  await expect(renamed).toBeVisible();

  // The public link works for someone who isn't signed in.
  await renamed.getByRole("button", { name: /More actions/ }).click();
  await page.getByRole("menuitem", { name: "Copy public link" }).click();
  await expect(page.getByText("Link copied.").first()).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/media\/[A-Za-z0-9]{40}\/smart-choice-logo\.png$/);
  const visitor = await browser.newContext();
  const response = await visitor.request.get(link);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalScroll(page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // Keyboard: the menu opens from the button and moves with the arrow keys.
  const brochure = page.locator(".media-tile").filter({ hasText: "brochure.pdf" });
  await brochure.getByRole("button", { name: /More actions/ }).click();
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // Move the logo to My files: its public link stops working.
  await renamed.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  const move = page.getByRole("dialog", { name: /Move/ });
  await move.locator('select[name="folder_id"]').selectOption("");
  await move.getByRole("button", { name: "Move" }).click();
  await expect(renamed).toHaveCount(0);
  expect((await visitor.request.get(link)).status()).toBe(404);
  await visitor.close();

  // A folder with files in it can't be deleted; the file goes to Trash with typed DELETE.
  await page.getByRole("link", { name: "Media", exact: true }).first().click();
  await page.locator(".media-tile").filter({ hasText: folderName }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  let confirm = page.getByRole("dialog", { name: "Delete this folder?" });
  await confirm.locator('input[name="confirmation"]').fill("DELETE");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(confirm.getByText("Empty the folder first")).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("link", { name: new RegExp(folderName) }).click();
  await brochure.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  confirm = page.getByRole("dialog", { name: "Delete this file?" });
  await confirm.locator('input[name="confirmation"]').fill("DELETE");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(brochure).toHaveCount(0);
  await crashes.assertHealthy();
});

test("an administrator writes a check, reconciles the bank against its statement and plans a budget on a phone", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const stamp = Date.now().toString().slice(-6);
  const bank = `E2E check account ${stamp}`, payee = `E2E Lumber ${stamp}`;
  await page.goto("/admin/accounting/accounts/new");
  await page.locator('input[name="name"]').fill(bank);
  await page.locator('select[name="type"]').selectOption("bank");
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByRole("status")).toHaveText("Account added.");

  await page.goto("/admin/accounting/checks/new");
  await page.locator('select[name="ledger_account_id"]').selectOption({ label: bank });
  await expect(page.locator('input[name="check_number"]')).toHaveAttribute("placeholder", "Next is 1001");
  await page.locator('input[name="payee"]').fill(payee);
  await page.locator('input[name="memo"]').fill("Deck boards");
  await page.locator('select[name="line_account"]').first().selectOption({ label: "Uncategorised expense" });
  await page.locator('input[name="line_amount"]').first().fill("250");
  await expect(page.locator(".journal-totals")).toContainText("$250.00");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Write check" }).click();
  await expect(page).toHaveURL(/\/admin\/accounting\/checks\/\d+\?saved=written$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check 1001");
  await expect(page.locator(".check-words")).toContainText("Two hundred fifty and 00/100");
  await assertNoHorizontalScroll(page);

  await page.goto("/admin/accounting/reconcile");
  await page.locator('select[name="account_id"]').selectOption({ label: bank });
  await page.locator('input[name="statement_date"]').fill("2100-01-01");
  await page.locator('input[name="statement_balance"]').fill("-250");
  await page.getByRole("button", { name: "Start reconciling" }).click();
  await expect(page).toHaveURL(/\/admin\/accounting\/reconcile\/\d+$/);
  await expect(page.getByRole("button", { name: "Finish" })).toBeDisabled();
  await page.locator(".reconcile-lines label", { hasText: payee }).click();
  await expect(page.locator(".reconcile-totals .balanced")).toContainText("$0.00");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page).toHaveURL(/\?saved=finished$/);
  await expect(page.getByRole("status")).toHaveText("Reconciled. The books match the statement.");

  await page.goto("/admin/accounting/budgets");
  await page.locator('input[name="name"]').fill(`E2E plan ${stamp}`);
  await page.getByLabel("An empty budget").check();
  await page.getByRole("button", { name: "Create budget" }).click();
  await expect(page).toHaveURL(/\/admin\/accounting\/budgets\/\d+\?edit=1$/);
  const first = page.locator('.budget-grid input[name^="amount["]').first();
  await first.fill("1200");
  await page.getByRole("button", { name: "Spread evenly" }).first().click();
  await expect(first).toHaveValue("100.00");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page).toHaveURL(/\?saved=1$/);
  await expect(page.getByRole("status")).toHaveText("Budget saved.");
  await expect(page.getByRole("heading", { level: 2, name: "Income" })).toBeVisible();

  const exported = await page.request.get("/accounting-export/accounts-csv");
  expect(exported.status()).toBe(200);
  expect(await exported.text()).toContain(bank);
  await crashes.assertHealthy();
});

test("a bank statement is uploaded, matched to the books, added to an account and undone on a phone", async ({ page }) => {
  test.setTimeout(75_000); // Many saves in a row, against the one-request-at-a-time local API.
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const stamp = Date.now().toString().slice(-6);
  const bank = `E2E feed account ${stamp}`, payee = `E2E Landlord ${stamp}`;
  await page.goto("/admin/accounting/accounts/new");
  await page.locator('input[name="name"]').fill(bank);
  await page.locator('select[name="type"]').selectOption("bank");
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByRole("status")).toHaveText("Account added.");
  await page.goto("/admin/accounting/checks/new");
  await page.locator('select[name="ledger_account_id"]').selectOption({ label: bank });
  await page.locator('input[name="check_date"]').fill("2026-12-01");
  await page.locator('input[name="payee"]').fill(payee);
  await page.locator('select[name="line_account"]').first().selectOption({ label: "Uncategorised expense" });
  await page.locator('input[name="line_amount"]').first().fill("250.17");
  await page.getByRole("button", { name: "Write check" }).click();
  await expect(page).toHaveURL(/\?saved=written$/);

  await page.goto("/admin/accounting/bank/import");
  await page.locator('select[name="ledger_account_id"]').selectOption({ label: bank });
  await page.locator('input[name="file"]').setInputFiles({ name: "statement.csv", mimeType: "text/csv", buffer: Buffer.from(
    `Date,Description,Amount,Check Number\n12/03/2026,Check paid ${stamp},-250.17,1001\n12/04/2026,Fuel stop ${stamp},-41.93,\n12/05/2026,Deposit ${stamp},310.29,\n`) });
  await page.getByRole("button", { name: "Bring them in" }).click();
  await expect(page).toHaveURL(/\/admin\/accounting\/bank\?feed=\d+&saved=file/);
  await expect(page.getByRole("status")).toContainText("3 new transactions.");
  await assertNoHorizontalScroll(page);

  await expect(page.locator(".bank-row", { hasText: "Check paid" })).toContainText(payee);
  await page.getByRole("button", { name: `Confirm the match for Check paid ${stamp}` }).click();
  await expect(page.locator(".bank-row", { hasText: "Check paid" })).toHaveCount(0);
  await page.getByLabel(`Account for Fuel stop ${stamp}`).selectOption({ label: "Uncategorised expense" });
  await page.getByRole("button", { name: `Add Fuel stop ${stamp}` }).click();
  await expect(page.locator(".bank-row", { hasText: "Fuel stop" })).toHaveCount(0);

  // The deposit is 300.29 of sales and a 10.00 refund: the blank line takes the rest.
  await page.getByRole("link", { name: `More for Deposit ${stamp}` }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Deposit ${stamp}`);
  await expect(page.locator(".journal-totals")).toContainText("$310.29 left to place");
  await page.getByLabel("Line 1 account").selectOption({ label: "Sales" });
  await expect(page.locator(".journal-totals")).toContainText("Nothing left to place");
  await page.getByRole("button", { name: "Add line" }).click();
  await page.getByLabel("Line 2 account").selectOption({ label: "Uncategorised expense" });
  await page.getByLabel("Line 2 amount").fill("10");
  await expect(page.getByLabel("Line 1 amount")).toHaveAttribute("placeholder", "300.29");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/&saved=sorted$/);
  await expect(page.getByRole("heading", { level: 3, name: "All sorted" })).toBeVisible();

  await page.getByRole("link", { name: "Sorted", exact: true }).click();
  await expect(page.locator(".bank-row", { hasText: "Check paid" })).toContainText("Matched to");
  await expect(page.locator(".bank-row", { hasText: "Deposit" })).toContainText("Sales, Uncategorised expense");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: `Undo Fuel stop ${stamp}` }).click();
  await expect(page).toHaveURL(/&saved=undone$/);
  await expect(page.locator(".bank-row", { hasText: "Fuel stop" })).toBeVisible();

  await page.goto("/admin/accounting/reconcile");
  await page.locator('select[name="account_id"]').selectOption({ label: bank });
  await page.locator('input[name="statement_date"]').fill("2100-01-01");
  await page.locator('input[name="statement_balance"]').fill("60.12");
  await page.getByRole("button", { name: "Start reconciling" }).click();
  await page.getByRole("button", { name: "Tick the 2 the bank feed shows" }).click();
  await expect(page.locator(".reconcile-totals .balanced")).toContainText("$0.00");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("an administrator adds accounts and a balanced journal entry, and the balance sheet shows it", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const stamp = Date.now().toString().slice(-6);
  const bank = `E2E checking ${stamp}`, equity = `E2E owner investment ${stamp}`;

  // Published demo invoices already post to the built-in accounts.
  await page.goto("/admin/accounting");
  await expect(page.getByRole("link", { name: "Accounts receivable", exact: true })).toBeVisible();
  for (const [name, type] of [[bank, "bank"], [equity, "equity"]]) {
    await page.goto("/admin/accounting/accounts/new");
    await page.locator('input[name="name"]').fill(name);
    await page.locator('select[name="type"]').selectOption(type);
    await page.getByRole("button", { name: "Add account" }).click();
    await expect(page.getByRole("status")).toHaveText("Account added.");
  }

  await page.goto("/admin/accounting/journal/new");
  await page.locator('input[name="memo"]').fill(`Owner put money in ${stamp}`);
  await page.locator('select[name="line_account"]').nth(0).selectOption({ label: bank });
  await page.locator('input[name="line_debit"]').nth(0).fill("1000");
  await page.locator('select[name="line_account"]').nth(1).selectOption({ label: equity });
  await page.locator('input[name="line_credit"]').nth(1).fill("900");
  await expect(page.locator(".journal-totals")).toContainText("Off by $100.00");
  await page.locator('input[name="line_credit"]').nth(1).fill("1000");
  await expect(page.locator(".journal-totals")).toContainText("Balanced");
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Add entry" }).click();
  await expect(page).toHaveURL(/\/admin\/accounting\/journal\/\d+\?saved=added$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Owner put money in ${stamp}`);
  await expect(page.getByRole("row", { name: new RegExp(bank) })).toContainText("$1,000.00");

  await page.goto("/admin/accounting/reports?report=balance-sheet");
  await expect(page.getByRole("row", { name: new RegExp(bank) })).toContainText("$1,000.00");
  await expect(page.getByRole("row", { name: new RegExp(equity) })).toContainText("$1,000.00");
  await expect(page.locator(".notice.error")).toHaveCount(0);
  await assertNoHorizontalScroll(page);
  await page.goto("/admin/accounting/reports?report=profit-and-loss");
  await expect(page.getByRole("row", { name: /Net income/ })).toBeVisible();

  // Staff without the accounting grant are sent back to the overview.
  const staffPage = await (await browser.newContext()).newPage();
  await signIn(staffPage, "staff", accounts.staff);
  await expect(staffPage).toHaveURL(/\/admin$/);
  await staffPage.goto("/admin/accounting");
  await expect(staffPage).toHaveURL(/\/admin\?denied=accounting\.view$/);
  await crashes.assertHealthy();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("a staff member works in Spanish and switches back", async ({ page }) => {
    test.setTimeout(90_000); // Many pages, against the one-request-at-a-time local API.
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    const language = async (name: string) => {
      await page.goto("/admin/profile");
      await page.locator('select[name="locale"]').selectOption({ label: name });
      await page.locator('form:has(select[name="locale"]) button[type="submit"]').click();
    };
    try {
      await language("Español");
      await expect(page.getByRole("status").filter({ hasText: "Perfil guardado." })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "es");
      for (const [path, heading] of [["/admin/leads", "Prospectos"], ["/admin/customers", "Clientes"], ["/admin/settings", "Configuración"], ["/admin/accounting/bank", "Movimientos bancarios"]] as const) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }), path).toHaveText(heading);
        await assertNoHorizontalScroll(page);
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/es${path.replaceAll("/", "-")}.png`, fullPage: true });
      }
      // The Help chat answers with the Spanish button names.
      await page.getByRole("button", { name: "Pedir ayuda" }).click();
      const chat = page.getByRole("dialog", { name: "Chat de ayuda" });
      await chat.getByLabel("Su pregunta").fill("¿Cómo agrego un prospecto?");
      await chat.getByRole("button", { name: "Enviar" }).click();
      await expect(chat.getByRole("log")).toContainText("presione Nuevo prospecto");
      await page.keyboard.press("Escape");
      // A refusal written by the API comes back in Spanish too.
      await page.goto("/admin/profile");
      const change = page.locator('form:has(input[name="password_confirmation"])');
      await change.locator('input[name="current_password"]').fill("not-my-password-1");
      await change.locator('input[name="password"]').fill("Another-password-2026");
      await change.locator('input[name="password_confirmation"]').fill("Another-password-2026");
      await change.locator('button[type="submit"]').click();
      await expect(change).toContainText("La contraseña actual");
    } finally {
      // The other checks expect this demo administrator in English.
      await language("English");
    }
    await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await crashes.assertHealthy();
  });

  test("a customer switches the portal to Spanish and back", async ({ page }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "customer", accounts.customer);
    await expect(page).toHaveURL(/\/portal$/);
    const language = async (name: string, saved: string) => {
      await page.goto("/portal/profile");
      await page.locator('select[name="locale"]').selectOption({ label: name });
      await page.locator('form:has(select[name="locale"]) button[type="submit"]').click();
      await expect(page.getByRole("status")).toHaveText(saved);
    };
    try {
      await language("Español", "Perfil guardado.");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Su perfil");
      await expect(page.locator(".portal")).toHaveAttribute("lang", "es");
      for (const [path, heading] of [["/portal/documents", "Documentos"], ["/portal/agreements", "Acuerdos"], ["/portal/files", "Archivos"], ["/portal/support", "Solicitudes de soporte"], ["/portal/statement", "Estado de cuenta"], ["/portal/support/new", "Nueva solicitud de soporte"]] as const) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }), path).toHaveText(heading);
        await assertNoHorizontalScroll(page);
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/es${path.replaceAll("/", "-")}.png`, fullPage: true });
      }
      await page.goto("/portal");
      await expect(page.getByRole("navigation", { name: "Navegación del cliente (móvil)" }).getByRole("link", { name: "Proyectos" })).toBeVisible();
      await expect(page).toHaveTitle(/Proyectos|Portal|Smart Choice/);
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/es-portal.png`, fullPage: true });
      const project = page.getByRole("link", { name: /Ver proyecto/ }).first();
      if (await project.count()) {
        await project.click();
        await expect(page.getByRole("link", { name: "Volver a sus proyectos" })).toBeVisible();
        await assertNoHorizontalScroll(page);
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/es-project.png`, fullPage: true });
      }
    } finally {
      // The other checks expect this demo customer in English.
      await page.goto("/portal/profile");
      await page.locator('select[name="locale"]').selectOption({ label: "English" });
      await page.locator('form:has(select[name="locale"]) button[type="submit"]').click();
    }
    await expect(page.getByRole("status")).toHaveText("Profile saved.");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your profile");
    await crashes.assertHealthy();
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("an administrator sets up who answers the business number and their own phone", async ({ page }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/phone");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Phone and texts");
    // The demo has no Twilio keys, so the page says calling and texting are off.
    await expect(page.getByRole("status").filter({ hasText: "Calling and texting are off" })).toBeVisible();
    await page.locator('input[name="call_phone"]').fill("(555) 010-2030");
    await page.getByRole("button", { name: "Save my number" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Your number is saved." })).toBeVisible();
    await assertNoHorizontalScroll(page);
    await page.getByRole("link", { name: "Calls" }).click();
    await expect(page.getByRole("heading", { name: "Calls", level: 2 })).toBeVisible();
    await expect(page.locator(".phone-call-list li").first()).toContainText("Appointment set");
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/phone-calls.png`, fullPage: true });
    await page.getByRole("link", { name: /^Texts/ }).click();
    await page.getByRole("link", { name: /screen enclosures/ }).click();
    await expect(page.locator(".text-bubbles")).toContainText("Hi, do you install screen enclosures in Tampa?");
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/phone-thread.png`, fullPage: true });

    await page.goto("/admin/phone/settings");
    await expect(page.getByText("Not connected.")).toBeVisible();
    await page.getByRole("checkbox", { name: /Avery Bennett/ }).check();
    await page.locator('textarea[name="dispositions"]').fill("Booked a visit\nCall back later\nNot interested");
    await page.getByRole("checkbox", { name: "Appointment reminder" }).check();
    await assertNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Save phone settings" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Phone settings saved." })).toBeVisible();
    await page.reload();
    await expect(page.locator('textarea[name="dispositions"]')).toHaveValue("Booked a visit\nCall back later\nNot interested");
    await expect(page.getByRole("checkbox", { name: "Appointment reminder" })).toBeChecked();

    // Staff without the phone grant don't get the page.
    const staffPage = await (await page.context().browser()!.newContext()).newPage();
    await signIn(staffPage, "staff", accounts.staff);
    await expect(staffPage).toHaveURL(/\/admin$/);
    await staffPage.goto("/admin/phone");
    await expect(staffPage).toHaveURL(/\/admin\?denied=phone\.use$/);
    await crashes.assertHealthy();
  });

  test("a staff member sets a daily alarm, changes it and deletes it", async ({ page }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.staff);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/alarms");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My alarms");
    await expect(page.getByText("No alarms yet.")).toBeVisible();
    await page.locator('input[name="title"]').fill("Check the crew schedule");
    await page.locator('input[name="time"]').fill("08:30");
    // Weekdays are ticked to start with; add Saturday.
    await page.getByRole("checkbox", { name: "Saturday" }).check();
    await page.locator('textarea[name="note"]').fill("Text the crews any changes.");
    await assertNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Add alarm" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Alarm added." })).toBeVisible();
    const row = page.locator(".alarm-list li").filter({ hasText: "Check the crew schedule" });
    await expect(row).toContainText("8:30 AM");
    await expect(row).toContainText("Mon, Tue, Wed, Thu, Fri, Sat");
    await expect(row).toContainText("Next:");
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/alarms.png`, fullPage: true });

    // Make it due and run the every-minute command against the same throwaway database: the card rings on any page.
    const artisan = (...args: string[]) => execFileSync("php", ["artisan", ...args], { cwd: path.resolve(__dirname, "../../backend"), env: process.env, stdio: "pipe" });
    artisan("tinker", "--execute=App\\Models\\Alarm::query()->update(['next_fire_at' => now()->subMinute()]);");
    artisan("crm:fire-alarms");
    await page.goto("/admin/tasks");
    const card = page.getByRole("region", { name: "Alarms ringing" }).getByRole("alert");
    await expect(card).toContainText("Check the crew schedule");
    await expect(card).toContainText("Text the crews any changes.");
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/alarm-ringing.png` });
    await card.getByRole("button", { name: "Snooze 10 min" }).click();
    await expect(page.getByRole("region", { name: "Alarms ringing" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Alarms ringing" })).toHaveCount(0);
    await page.goto("/admin/alarms");

    await row.getByRole("button", { name: "Edit Check the crew schedule" }).click();
    await row.getByRole("checkbox", { name: "Saturday" }).uncheck();
    await row.getByRole("checkbox", { name: "On", exact: true }).uncheck();
    await row.getByRole("button", { name: "Save alarm" }).click();
    await expect(row).toContainText("Weekdays");
    await expect(row).toContainText("Off");
    await expect(row).not.toContainText("Next:");

    // A spoken clip of your own (a tiny MP3: ID3 header and one silent frame).
    await row.getByRole("button", { name: "Edit Check the crew schedule" }).click();
    const mp3 = Buffer.concat([Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00", "latin1"), Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413)]);
    await row.getByLabel(/Your own sound/).setInputFiles({ name: "Call James.mp3", mimeType: "audio/mpeg", buffer: mp3 });
    await row.getByRole("button", { name: "Upload sound" }).click();
    await expect(row.getByRole("status")).toContainText("Sound added");
    await expect(row).toContainText("Own sound");
    await expect(row.locator('select[name="sound"]')).toHaveValue("custom");
    // Taking the clip off puts the alarm back on a built-in sound.
    await row.getByRole("button", { name: "Remove", exact: true }).click();
    const prompt = page.getByRole("dialog", { name: "Remove this sound?" });
    await prompt.locator('input[name="confirmation"]').fill("DELETE");
    await prompt.getByRole("button", { name: "Remove sound" }).click();
    await expect(row.locator('select[name="sound"]')).toHaveValue("chime");
    await expect(row.getByText("Call James.mp3")).toHaveCount(0);
    await row.getByRole("button", { name: "Close Check the crew schedule" }).click();

    await row.getByRole("button", { name: "Delete" }).click();
    await page.locator('dialog input[name="confirmation"]').fill("DELETE");
    await page.getByRole("dialog").getByRole("button", { name: /Delete/ }).click();
    await expect(page.getByText("No alarms yet.")).toBeVisible();
    await crashes.assertHealthy();
  });

  test("an administrator chooses which Telegram chats get alerts", async ({ page }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/telegram");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Telegram alerts");
    // The demo has no bot token: the page says so, but chats and events can be chosen now.
    await expect(page.getByText("Not connected.")).toBeVisible();
    await page.locator('input[name="chat_id"]').first().fill("not a chat");
    await page.getByRole("button", { name: "Save alerts" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Use the chat number" })).toBeVisible();
    await page.locator('input[name="chat_id"]').first().fill("-1001234567890");
    await page.locator('input[name="chat_name"]').first().fill("Office group");
    await page.getByRole("button", { name: "Add a chat" }).click();
    await page.locator('input[name="chat_id"]').nth(1).fill("@smartchoicealerts");
    await page.getByRole("checkbox", { name: /New lead/ }).check();
    await page.getByRole("checkbox", { name: /Payment received/ }).check();
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/telegram.png`, fullPage: true });
    await page.getByRole("button", { name: "Save alerts" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Telegram alerts saved." })).toBeVisible();
    await page.reload();
    await expect(page.locator('input[name="chat_id"]')).toHaveCount(2);
    await expect(page.locator('input[name="chat_name"]').first()).toHaveValue("Office group");
    await expect(page.getByRole("checkbox", { name: /New lead/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Invoice published/ })).not.toBeChecked();
    await page.getByRole("button", { name: "Remove chat Office group" }).click();
    await page.getByRole("button", { name: "Save alerts" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Telegram alerts saved." })).toBeVisible();
    await page.reload();
    await expect(page.locator('input[name="chat_id"]')).toHaveCount(1);
    await expect(page.locator('input[name="chat_id"]')).toHaveValue("@smartchoicealerts");

    // Staff don't get the page.
    const staffPage = await (await page.context().browser()!.newContext()).newPage();
    await signIn(staffPage, "staff", accounts.staff);
    await expect(staffPage).toHaveURL(/\/admin$/);
    await staffPage.goto("/admin/telegram");
    await expect(staffPage).toHaveURL(/\/admin\?denied=admin$/);
    await crashes.assertHealthy();
  });
});

test.describe("solar on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("staff size a solar system, the customer accepts the proposal in Spanish, and a lead comes of it", async ({ page, browser }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/solar");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Solar");
    await page.locator('input[name="first_name"]').fill("Rosa");
    await page.locator('input[name="last_name"]').fill("Diaz");
    await page.locator('input[name="email"]').fill("rosa.diaz@example.test");
    await page.locator('input[name="phone"]').fill("813-555-0142");
    await page.locator('input[name="address"]').fill("12 Palm Avenue");
    await page.locator('input[name="city"]').fill("Tampa");
    await page.locator('input[name="zip"]').fill("33602");
    await page.locator('input[name="average_monthly_bill"]').fill("180");
    await assertNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Run the analysis" }).click();
    await expect(page).toHaveURL(/\/admin\/solar\/\d+$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rosa Diaz");
    // No Google key in the demo: the form said so and the quick estimate sized it.
    await expect(page.locator(".sales-facts")).toContainText("Quick estimate");
    await expect(page.locator(".solar-figures")).toContainText("System size");
    await expect(page.locator(".solar-month")).toHaveCount(12);
    await page.getByRole("button", { name: "Prepare a proposal" }).click();
    await expect(page.getByRole("heading", { name: "Rosa Solar Proposal" })).toBeVisible();
    const link = await page.getByLabel("Customer link").inputValue();
    const proposalPath = new URL(link).pathname;
    expect(proposalPath).toMatch(/^\/solar\/proposal\/[a-f0-9]{48}$/);
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/solar-analysis.png`, fullPage: true });

    // The customer opens the link without signing in, switches to Spanish, asks a question and accepts.
    const customer = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
    const customerCrashes = watchForCrashes(customer);
    await customer.goto(proposalPath);
    await expect(customer.getByRole("heading", { level: 1 })).toHaveText("Rosa Solar Proposal");
    await customer.getByRole("link", { name: "Switch to Español" }).click();
    await expect(customer).toHaveURL(/lang=es$/);
    await expect(customer.getByRole("heading", { name: "Su respuesta" })).toBeVisible();
    await expect(customer.locator(".solar-figures")).toContainText("Tamaño del sistema");
    await customer.locator('form:has(textarea[name="body"]) input[name="name"]').fill("Rosa Diaz");
    await customer.locator('textarea[name="body"]').fill("¿Incluye la batería?");
    await customer.getByRole("button", { name: "Enviar" }).click();
    await expect(customer.getByRole("status").filter({ hasText: "Enviado." })).toBeVisible();
    await customer.reload();
    await expect(customer.locator(".solar-comments")).toContainText("¿Incluye la batería?");
    await customer.locator('form:has(button[value="accept"]) input[name="name"]').fill("Rosa Diaz");
    await customer.locator('form:has(button[value="accept"]) input[name="email"]').fill("rosa.diaz@example.test");
    await assertNoHorizontalScroll(customer);
    if (process.env.E2E_SHOTS) await customer.screenshot({ path: `${process.env.E2E_SHOTS}/solar-proposal-es.png`, fullPage: true });
    await customer.getByRole("button", { name: "Aceptar la propuesta" }).click();
    await expect(customer.getByRole("status").filter({ hasText: "¡Gracias!" })).toBeVisible();
    await customerCrashes.assertHealthy();

    // Staff see the answer and the question, reply, and make a lead from the analysis.
    await page.reload();
    await expect(page.locator(".solar-proposal")).toContainText("Accepted by Rosa Diaz");
    await expect(page.locator(".solar-proposal .solar-comments")).toContainText("¿Incluye la batería?");
    await page.getByRole("button", { name: "Make a lead" }).click();
    await expect(page.getByRole("link", { name: "Rosa Diaz" })).toHaveAttribute("href", /\/admin\/leads\/\d+$/);
    await expect(page.getByRole("button", { name: "Make a lead" })).toHaveCount(0);

    // Delete it: it goes to Trash.
    await page.getByRole("button", { name: "Delete analysis" }).click();
    await page.locator('dialog input[name="confirmation"]').fill("DELETE");
    await page.getByRole("dialog").getByRole("button", { name: /Delete/ }).click();
    await expect(page).toHaveURL(/\/admin\/solar\?deleted=1$/);
    await expect(page.getByRole("status").filter({ hasText: "Analysis deleted." })).toBeVisible();

    // Staff without the Solar grant don't get the page.
    const staffPage = await (await browser.newContext()).newPage();
    await signIn(staffPage, "staff", accounts.staff);
    await expect(staffPage).toHaveURL(/\/admin$/);
    await staffPage.goto("/admin/solar");
    await expect(staffPage).toHaveURL(/\/admin\?denied=solar\.manage$/);
    await crashes.assertHealthy();
  });

  test("an administrator opens the public solar calculator and a visitor gets an estimate", async ({ page, browser }) => {
    const crashes = watchForCrashes(page);
    const visitor = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
    const visitorCrashes = watchForCrashes(visitor);
    await visitor.goto("/forms/solar");
    await expect(visitor.getByText("The solar calculator isn't available right now.")).toBeVisible();

    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/solar/settings");
    await expect(page.getByText(/Analyses use the quick estimate until/)).toBeVisible();
    await page.getByRole("checkbox", { name: "Anyone with the link can get an estimate" }).check();
    await assertNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Solar settings saved." })).toBeVisible();
    await page.locator('form:has(button:text("Add utility")) input[name="name"]').fill("Tampa Electric");
    await page.getByRole("button", { name: "Add utility" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Utility added." })).toBeVisible();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/solar-settings.png`, fullPage: true });

    // An old Solar Pro link still lands on the calculator, in Spanish when asked.
    await visitor.goto("/solar_pro/estimate?lang=es");
    await expect(visitor).toHaveURL(/\/forms\/solar\?lang=es$/);
    await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("¿Cuánto podría ahorrar con energía solar?");
    await visitor.locator('input[name="first_name"]').fill("Luis");
    await visitor.locator('input[name="last_name"]').fill("Ortega");
    await visitor.locator('input[name="email"]').fill("luis.ortega@example.test");
    await visitor.locator('input[name="phone"]').fill("(727) 555-0199");
    await visitor.locator('input[name="address"]').fill("40 Bay Drive");
    await visitor.locator('input[name="city"]').fill("Clearwater");
    await visitor.locator('input[name="zip"]').fill("33755");
    await visitor.locator('input[name="average_monthly_bill"]').fill("210");
    await visitor.locator('select[name="utility_id"]').selectOption({ label: "Tampa Electric" });
    await assertNoHorizontalScroll(visitor);
    await visitor.getByRole("button", { name: "Ver mi estimado" }).click();
    await expect(visitor).toHaveURL(/\/solar\/report\/[a-f0-9]{48}\?lang=es$/);
    await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Luis, esto es lo que la energía solar puede hacer por su casa");
    await expect(visitor.locator(".solar-month")).toHaveCount(12);
    await assertNoHorizontalScroll(visitor);
    if (process.env.E2E_SHOTS) await visitor.screenshot({ path: `${process.env.E2E_SHOTS}/solar-report-es.png`, fullPage: true });
    await visitorCrashes.assertHealthy();

    // The estimate became a lead from the Solar Portal, and the analysis is on the Solar page.
    await page.goto("/admin/solar");
    await page.getByRole("link", { name: "Luis Ortega" }).click();
    await expect(page.getByRole("link", { name: "Luis Ortega" })).toBeVisible();
    await expect(page.getByText("The public calculator")).toBeVisible();
    await crashes.assertHealthy();
  });
});

test.describe("add-ons on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("an administrator reads what each add-on gives, checks a key's format and connects and disconnects Telegram", async ({ page }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/addons");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add-ons and connections");
    // ops/e2e-local.sh gives made-up Google keys, so that one counts already.
    await expect(page.getByText("1 of 8 services connected")).toBeVisible();
    const telegram = page.getByRole("region", { name: "Telegram alerts" });
    await expect(telegram).toContainText("What you get");
    await expect(telegram).toContainText("Cost:");
    await expect(telegram).toContainText("If you disconnect:");
    await expect(page.getByRole("region", { name: "Quick resources" })).toContainText("If you uninstall:");
    await assertNoHorizontalScroll(page);

    // A key in the wrong shape is caught before anything is sent to the service.
    await telegram.getByText("Connect", { exact: true }).click();
    await expect(telegram.getByRole("link", { name: /BotFather/ })).toHaveAttribute("href", "https://t.me/BotFather");
    await telegram.locator('input[name="bot_token"]').fill("not a token");
    await telegram.locator('input[name="current_password"]').fill(demoPassword);
    await telegram.getByRole("button", { name: "Save and test" }).click();
    await expect(telegram.getByRole("alert")).toContainText("A bot token looks like");
    await expect(telegram.locator(".pill")).toHaveText("Not connected");

    // A wrong CRM password also stops before anything is sent.
    const google = page.getByRole("region", { name: "Sign in with Google" });
    await google.getByText("Change keys", { exact: true }).click();
    await expect(google.locator("input[readonly]").first()).toHaveValue(/\/auth\/google\/callback$/);
    await google.locator('input[name="client_id"]').fill("1234-demo.apps.googleusercontent.com");
    await google.locator('input[name="client_secret"]').fill("GOCSPX-demo-secret-0123456789");
    await google.locator('input[name="current_password"]').fill("not my password");
    await google.getByRole("button", { name: "Save and test" }).click();
    await expect(google.getByRole("alert")).toContainText("That password is incorrect.");
    await expect(google.locator(".pill")).toHaveText("Connected");

    // ops/e2e-local.sh points Telegram at a closed port, so the keys are saved with a note that the check couldn't run.
    await telegram.locator('input[name="bot_token"]').fill(`123456789:${"demo-token".repeat(4)}`);
    await telegram.locator('input[name="current_password"]').fill(demoPassword);
    await telegram.getByRole("button", { name: "Save and test" }).click();
    await expect(telegram.getByRole("alert")).toContainText("Saved, but the service couldn't be reached");
    await expect(telegram.locator(".pill")).toHaveText("Connected");
    await expect(telegram.locator('input[name="bot_token"]')).toHaveValue("");
    await expect(page.getByText("2 of 8 services connected")).toBeVisible();
    await expect(page.getByText("Automatic jobs aren't running")).toBeVisible();
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/addons.png`, fullPage: true });

    await telegram.getByRole("button", { name: "Disconnect" }).click();
    await page.locator('dialog input[name="confirmation"]').fill("DELETE");
    await page.locator('dialog input[name="current_password"]').fill(demoPassword);
    await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByText("1 of 8 services connected")).toBeVisible();
    await expect(page.getByRole("region", { name: "Telegram alerts" }).locator(".pill")).toHaveText("Not connected");
    await crashes.assertHealthy();
  });
});

test.describe("long names on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("knowledge base, announcements and vendor pages don't scroll sideways", async ({ page }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);

    // A group name as long as a real one ("Tips and recommendations for construction projects") used to stretch the filter.
    await page.goto("/admin/knowledge-base/groups");
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add group" }) }).first();
    await form.locator('input[name="name"]').fill("Tips and recommendations for construction projects");
    await form.getByRole("button", { name: "Add group" }).click();
    await expect(page.getByText("Tips and recommendations for construction projects").first()).toBeVisible();
    await page.goto("/admin/knowledge-base");
    await expect(page.locator('select[name="group"]')).toContainText("Tips and recommendations for construction projects");
    await assertNoHorizontalScroll(page);

    await page.goto("/admin/announcements");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await assertNoHorizontalScroll(page);

    await page.goto("/admin/vendors/new");
    await page.getByLabel("Company name").fill("Gulf Coast Roofing and Gutters");
    await page.getByRole("button", { name: "Add vendor" }).click();
    await expect(page).toHaveURL(/\/admin\/vendors\/\d+$/);
    await expect(page.getByRole("link", { name: "New order" })).toBeVisible();
    await assertNoHorizontalScroll(page);
    const portal = page.locator(".panel").filter({ has: page.getByRole("heading", { name: "Vendor portal" }) });
    expect(await portal.evaluate((element) => parseFloat(getComputedStyle(element).paddingLeft))).toBeGreaterThan(8);
    await crashes.assertHealthy();
  });
});

test.describe("customer sign-up on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("an administrator opens sign-up, a new customer creates an account and lands in the portal", async ({ page, browser }) => {
    const crashes = watchForCrashes(page);
    const visitor = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await visitor.goto("/register");
    await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Online sign-up is closed");
    await visitor.goto("/sign-in");
    await expect(visitor.getByRole("link", { name: "Create an account" })).toHaveCount(0);

    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/addons");
    const card = page.getByRole("region", { name: "Customer sign-up" });
    await expect(card).toContainText("Create an account");
    await card.getByRole("button", { name: "Install Customer sign-up" }).click();
    await expect(card.locator(".pill").first()).toHaveText("Installed");

    await visitor.goto("/sign-in");
    await visitor.getByRole("link", { name: "Create an account" }).click();
    await expect(visitor).toHaveURL(/\/register$/);
    await assertNoHorizontalScroll(visitor);
    await visitor.locator('input[name="name"]').fill("Riley Park");
    await visitor.locator('input[name="email"]').fill(`riley.${Date.now()}@example.test`);
    await visitor.locator('input[name="phone"]').fill("813 555 0177");
    await visitor.locator('input[name="address"]').fill("9 Harbor Way");
    await visitor.locator('input[name="city"]').fill("Tampa");
    await visitor.locator('input[name="state"]').fill("FL");
    await visitor.locator('input[name="zip"]').fill("33602");
    await visitor.locator('input[name="password"]').fill("short");
    await visitor.locator('input[name="password_confirmation"]').fill("short");
    // The browser itself asks for 12 characters before anything is sent.
    await visitor.getByRole("button", { name: "Create account" }).click();
    await expect(visitor).toHaveURL(/\/register$/);
    await visitor.locator('input[name="password"]').fill("Riley's portal password 1");
    await visitor.locator('input[name="password_confirmation"]').fill("A different password 1");
    await visitor.getByRole("button", { name: "Create account" }).click();
    await expect(visitor.getByText("The two passwords don't match.").first()).toBeVisible();
    await expect(visitor.locator('input[name="city"]')).toHaveValue("Tampa");
    await visitor.locator('input[name="password"]').fill("Riley's portal password 1");
    await visitor.locator('input[name="password_confirmation"]').fill("Riley's portal password 1");
    await visitor.getByRole("button", { name: "Create account" }).click();
    await expect(visitor).toHaveURL(/\/portal$/, { timeout: 15_000 });
    if (process.env.E2E_SHOTS) await visitor.screenshot({ path: `${process.env.E2E_SHOTS}/signup-portal.png`, fullPage: true });
    await visitor.close();

    await page.goto("/admin/customers");
    await expect(page.getByText("Riley Park").first()).toBeVisible();
    await page.goto("/admin/addons");
    await page.getByRole("region", { name: "Customer sign-up" }).getByRole("button", { name: "Uninstall Customer sign-up" }).click();
    await page.locator('dialog input[name="confirmation"]').fill("DELETE");
    await page.getByRole("dialog").getByRole("button", { name: /Uninstall/ }).click();
    await expect(page.getByRole("region", { name: "Customer sign-up" }).getByRole("button", { name: "Install Customer sign-up" })).toBeVisible();
    await crashes.assertHealthy();
  });
});

test.describe("links and shared files on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("staff add a supplier link, find it by tag and keep a private one to themselves", async ({ page }) => {
    const crashes = watchForCrashes(page);
    const name = `Tampa Glass ${Date.now()}`;
    await signIn(page, "staff", accounts.staff);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/links");
    await page.getByText("Add a link", { exact: true }).click();
    await page.locator('input[name="title"]').fill(name);
    await page.locator('input[name="url"]').fill("not an address");
    await page.locator('input[name="tags"]').fill("glass, windows");
    await page.getByRole("button", { name: "Add link" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Enter a web address");
    await expect(page.locator('input[name="title"]')).toHaveValue(name);
    await page.locator('input[name="url"]').fill("tampa-glass.example.test");
    await page.locator('input[name="group"]').fill("Hillsborough County");
    await page.getByRole("button", { name: "Add link" }).click();
    await expect(page.getByText("Link added.")).toBeVisible();
    await expect(page.getByRole("link", { name })).toHaveAttribute("href", "https://tampa-glass.example.test");
    await assertNoHorizontalScroll(page);
    await page.locator('input[name="q"]').fill("windows");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/q=windows/);
    await expect(page.getByRole("link", { name })).toBeVisible();

    await page.getByRole("button", { name: `Edit ${name}` }).click();
    const edit = page.getByRole("form", { name: `Edit ${name}` });
    await edit.locator('input[name="phone"]').fill("813-555-0100");
    await edit.locator('input[name="is_private"]').check();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/links-edit.png`, fullPage: true });
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Only you")).toBeVisible();
    await assertNoHorizontalScroll(page);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/links.png`, fullPage: true });
    await crashes.assertHealthy();

    await page.context().clearCookies();
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/links");
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  });

  test("a file reaches only the contact it is shared with", async ({ page }) => {
    const crashes = watchForCrashes(page);
    const name = `Kitchen plan ${Date.now()}`;
    await signIn(page, "staff", accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/files?q=Morgan");
    await page.getByRole("link", { name: "Morgan Household (Demo)" }).click();
    await page.getByText("Add a Dropbox or Google Drive link").click();
    await page.locator('input[name="name"]').fill(name);
    await page.locator('input[name="link_url"]').fill("https://www.dropbox.com/scl/fi/demo/plan.pdf");
    await page.getByRole("button", { name: "Add link" }).click();
    const row = page.getByRole("row", { name: new RegExp(name) });
    await expect(row).toContainText("Staff only");
    await row.getByText("Sharing", { exact: true }).click();
    await row.getByLabel("Only some contacts").check();
    await row.getByLabel("Jamie Morgan").check();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/files.png`, fullPage: true });
    await row.getByRole("button", { name: "Save sharing" }).click();
    await expect(row).toContainText("Shared with Jamie Morgan");
    await assertNoHorizontalScroll(page);

    for (const [email, count] of [[accounts.customer, 1], [accounts.siteContact, 0]] as const) {
      await page.context().clearCookies();
      await signIn(page, "customer", email);
      await expect(page).toHaveURL(/\/portal/);
      await page.goto("/portal/files");
      await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(count);
    }
    await crashes.assertHealthy();
  });
});

test("lists people check on a phone show their amounts and dates without sideways scrolling", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await page.setViewportSize({ width: 375, height: 812 });
  // Everything inside the first row of a list sits within the phone's width.
  const firstRowFits = async (label: string) => {
    const cells = page.getByRole("table", { name: label }).locator("tbody tr").first().locator("th, td");
    for (const cell of await cells.all()) {
      const box = (await cell.boundingBox())!;
      expect(box.x + box.width, `${label}: ${await cell.textContent()}`).toBeLessThanOrEqual(376);
    }
  };
  await signIn(page, "customer", accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/portal/documents");
  await firstRowFits("Sales documents");
  await assertNoHorizontalScroll(page);
  await page.goto("/portal/support");
  await assertNoHorizontalScroll(page);

  await page.context().clearCookies();
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/tasks");
  await firstRowFits("Tasks");
  await page.locator('input[name="q"]').fill("Cabinet installation");
  await page.locator('input[name="q"]').press("Enter");
  await expect(page).toHaveURL(/q=Cabinet/);
  await expect(page.getByRole("link", { name: "Cabinet installation", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Confirm vendor quote" })).toHaveCount(0);
  await assertNoHorizontalScroll(page);

  // Sections keep a gap between them, whichever page the visit starts on.
  await page.goto("/admin/time-off");
  const [asking, out] = [page.locator(".panel", { hasText: "Ask for time off" }), page.locator(".panel", { hasText: "Who is out" })];
  const [first, second] = [(await asking.boundingBox())!, (await out.boundingBox())!];
  expect(second.y - (first.y + first.height)).toBeGreaterThanOrEqual(12);
  await page.goto("/admin/files");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("a project manager copies a project, moves its dates, invoices it and sees it on the timeline, on a phone", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const name = `E2E job ${Date.now() % 100000}`;
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/projects?q=Morgan+Kitchen");
  await page.getByRole("link", { name: "Copy Morgan Kitchen Renovation" }).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="starts_on"]').fill("2027-03-01");
  await page.getByRole("button", { name: "Copy project" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const project = page.url().match(/projects\/(\d+)/)![1];

  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Adjust timeline" }).click();
  const dates = page.getByRole("dialog");
  await dates.locator('input[name="deadline_on"]').fill("2027-02-01");
  await dates.getByRole("button", { name: "Save" }).click();
  await expect(dates.getByRole("alert")).toBeVisible();
  await dates.locator('input[name="deadline_on"]').fill("2027-05-01");
  await dates.locator('input[name="reason"]').fill("Cabinets arrive late");
  await dates.getByRole("button", { name: "Save" }).click();
  await expect(dates).toHaveCount(0);
  await expect(page.locator(".record-facts").getByText("May 1, 2027")).toBeVisible();
  await openProjectTab(page, "Activity");
  await expect(page.getByText("noted a delay: Cabinets arrive late")).toBeVisible();
  await openProjectTab(page, "Timeline");
  await expect(page.getByRole("region", { name: "Timeline of the project" }).getByRole("link", { name: "Cabinet installation" })).toBeVisible();
  await assertNoHorizontalScroll(page);

  await page.goto(`/admin/projects/${project}/edit`);
  await page.locator('input[name="cost"]').fill("4,500");
  await page.getByRole("button", { name: "Update project" }).click();
  await expect(page.getByText("Project updated.")).toBeVisible();
  await page.getByRole("link", { name: "Invoice project" }).click();
  await page.locator('input[name="amount"]').fill("1500");
  await page.getByRole("button", { name: "Create draft invoice" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+/);
  await expect(page.getByText("$1,500.00").filter({ visible: true }).first()).toBeVisible();

  await page.goto("/admin/projects?view=timeline");
  await expect(page.getByRole("region", { name: "Timeline of all projects" }).getByRole("link", { name })).toBeVisible();
  await assertNoHorizontalScroll(page);
  await page.goto(`/admin/projects/${project}`);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Delete project" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Project moved to Trash.")).toBeVisible();
  await crashes.assertHealthy();
});

test("an administrator adds a project status, uses it on many projects and sees it counted", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const status = `E2E punch list ${Date.now() % 100000}`;
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/project-statuses");
  await page.getByLabel("Name for new status").fill(status);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByLabel(`Name for ${status}`)).toBeVisible();
  await page.goto("/admin/projects?q=Parker");
  await page.getByLabel("Select all").check();
  await page.getByRole("button", { name: /Change selected/ }).click();
  await page.getByRole("button", { name: status }).click();
  const chip = page.getByRole("navigation", { name: "Show" }).getByRole("link", { name: status });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page.getByRole("link", { name: "Parker Exterior Refresh", exact: true })).toBeVisible();
  await crashes.assertHealthy();
});

test("staff add an expense with tax, charge the customer for it and find it again", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now();
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/expense-categories");
  await page.getByLabel("Name for new category").fill(`E2E dumpster ${stamp}`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByLabel(`Name for E2E dumpster ${stamp}`)).toBeVisible();

  await page.goto("/admin/expenses");
  await page.getByRole("link", { name: "New expense" }).click();
  await page.locator('input[name="receipts"]').setInputFiles({ name: "receipt.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await page.locator('input[name="title"]').fill(`E2E roll-off ${stamp}`);
  await page.locator('select[name="category"]').selectOption({ label: `E2E dumpster ${stamp}` });
  await page.locator('input[name="amount"]').fill("385.40");
  await page.locator('select[name="customer"]').selectOption({ index: 1 });
  await page.locator('input[name="billable"]').check();
  await page.locator('select[name="payment_method"]').selectOption("check");
  await page.locator('input[name="reference"]').fill("E2E-77");
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `E2E roll-off ${stamp}` })).toBeVisible();
  await expect(page.getByRole("link", { name: "receipt.pdf" })).toBeVisible();

  // The list finds it by its reference, and marks it as still to be charged.
  await page.goto("/admin/expenses?q=E2E-77");
  const row = page.getByRole("row", { name: new RegExp(`E2E roll-off ${stamp}`) });
  await expect(row).toContainText("$385.40");
  await expect(row).toContainText("Not invoiced");
  await row.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Change selected" }).click();
  await page.getByRole("dialog").locator('select[name="payment_method"]').selectOption("cash");
  await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
  await expect(row).toContainText("Cash");

  await row.getByRole("link", { name: `View E2E roll-off ${stamp}` }).click();
  await page.getByRole("button", { name: "Convert to invoice" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/\d+/);
  await expect(page.getByText("$385.40").first()).toBeVisible();
  await page.goto("/admin/expenses?q=E2E-77");
  await expect(row).toContainText("Billed");
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});

test("a spreadsheet of expenses is checked before anything is saved", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now();
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/expenses/import");
  await page.locator('input[type="file"]').setInputFiles({ name: "expenses.csv", mimeType: "text/csv", buffer: Buffer.from(`Date,Amount,Name\n3/14/2026,149.99,E2E nails ${stamp}\n3/15/2026,oops,E2E screws ${stamp}\n`) });
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByText("1 expense is ready to import.")).toBeVisible();
  await expect(page.getByText(/The amount can’t be read/)).toBeVisible();
  await page.getByRole("button", { name: "Import expenses" }).click();
  await expect(page.getByText("Imported 1 expense.")).toBeVisible();
  await page.goto(`/admin/expenses?q=${encodeURIComponent(`E2E nails ${stamp}`)}`);
  await expect(page.getByRole("row", { name: new RegExp(`E2E nails ${stamp}`) })).toContainText("$149.99");
  await crashes.assertHealthy();
});

test("staff log tickets for a contact and for somebody new, note them, merge two and tidy the list", async ({ page }) => {
  const crashes = watchForCrashes(page);
  const stamp = Date.now();
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/support/departments");
  await page.getByLabel("Name for new service").fill(`E2E warranty ${stamp}`);
  await page.getByRole("button", { name: "Add service" }).click();
  await expect(page.getByLabel(`Name for E2E warranty ${stamp}`)).toBeVisible();

  for (const subject of [`E2E leak ${stamp}`, `E2E leak again ${stamp}`]) {
    await page.goto("/admin/support/new");
    await chooseContact(page, accounts.customer);
    await page.locator('input[name="subject"]').fill(subject);
    await page.locator('select[name="support_service_id"]').selectOption({ label: `E2E warranty ${stamp}` });
    await page.locator('input[name="cc"]').fill("spouse@smartchoice.test");
    await page.locator('textarea[name="message"]').fill("Called about the same leak.");
    await page.getByRole("button", { name: "Submit ticket" }).click();
    await expect(page.getByRole("heading", { level: 1, name: subject, exact: true })).toBeVisible();
  }
  const details = page.getByRole("region", { name: "Ticket details" });
  await expect(details).toContainText("spouse@smartchoice.test");
  await page.locator('textarea[name="message"]').fill("A plumber comes on Monday.");
  await page.getByLabel("Then mark the ticket as").selectOption("in_progress");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();
  await expect(page.locator('.page-heading select[name="status"]')).toHaveValue("in_progress");
  await page.getByRole("tab", { name: "Notes" }).click();
  await page.getByRole("button", { name: "Add a note" }).click();
  await page.locator('textarea[name="body"]').fill("Bring the long ladder.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Bring the long ladder.").first()).toBeVisible();

  // Both tickets are about one thing, so they become one.
  await page.goto(`/admin/support?q=${encodeURIComponent(String(stamp))}`);
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByLabel("Select all").check();
  await page.locator(".list-select").getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Merge selected" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Merge tickets" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`E2E leak again ${stamp}`) })).toContainText("Merged");
  await page.getByRole("link", { name: new RegExp(`^E2E leak ${stamp}`) }).first().click();
  await expect(page.getByText("A plumber comes on Monday.")).toBeVisible();
  await page.getByRole("tab", { name: "Other tickets" }).click();
  await expect(page.getByText("Merged into this one").first()).toBeVisible();

  // Somebody who isn't in the CRM gets the answers by email.
  await page.goto("/admin/support/new");
  await page.getByRole("button", { name: "Someone without a contact" }).click();
  await page.locator('input[name="guest_name"]').fill("Morgan Passerby");
  await page.locator('input[name="guest_email"]').fill(`morgan${stamp}@smartchoice.test`);
  await page.locator('input[name="subject"]').fill(`E2E deck question ${stamp}`);
  await page.locator('textarea[name="message"]').fill("Yes, we build decks.");
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(details).toContainText("Answers go by email.");
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalScroll(page);
  await page.goto("/admin/support");
  await assertNoHorizontalScroll(page);
  await crashes.assertHealthy();
});
