import { expect, test, type Page } from "@playwright/test";
import { accounts, assertNoHorizontalScroll, signIn, watchForCrashes } from "./helpers";

// Every file field has a × for each chosen file, and work can be given to several people.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const text = (name: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(name) });
const held = (page: Page, input: string) => page.locator(input).evaluate((field: HTMLInputElement) => Array.from(field.files ?? []).map((file) => file.name));

test.use({ viewport: { width: 375, height: 812 } });

async function admin(page: Page) {
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
}

test("a chosen file can be taken off again before sending", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "customer", accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/portal/support/new");
  const files = 'input[name="attachments"]';
  await page.locator(files).setInputFiles([text("wrong.txt"), text("right.txt")]);
  // Choosing again adds to the list, and the same file isn't listed twice.
  await page.locator(files).setInputFiles([{ name: "a-very-long-photo-name-from-the-phone-of-the-customer-kitchen.png", mimeType: "image/png", buffer: png }]);
  const chosen = page.getByRole("list", { name: "Chosen files" });
  await expect(chosen.getByRole("listitem")).toHaveCount(3);
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Remove wrong.txt" }).click();
  await expect(chosen.getByRole("listitem")).toHaveCount(2);
  await expect(page.locator(files)).toBeFocused();
  expect(await held(page, files)).toEqual(["right.txt", "a-very-long-photo-name-from-the-phone-of-the-customer-kitchen.png"]);
  await page.getByRole("button", { name: /^Remove a-very-long/ }).click();

  await page.locator('input[name="subject"]').fill("E2E file taken off");
  await page.locator('textarea[name="message"]').fill("Only one file is attached.");
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("heading", { name: "E2E file taken off" })).toBeVisible();
  await expect(page.getByRole("link", { name: "right.txt" })).toBeVisible();
  await expect(page.getByText("wrong.txt")).toHaveCount(0);

  // The list empties once a reply is sent.
  await page.locator(files).setInputFiles(text("reply.txt"));
  await page.locator('textarea[name="message"]').fill("One more file.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByRole("link", { name: "reply.txt" })).toBeVisible();
  await expect(chosen).toHaveCount(0);
  await crashes.assertHealthy();
});

test("an appearance image is taken off before publishing, and a published one is removed beside its field", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await admin(page);
  await page.goto("/admin/appearance");
  const field = page.getByLabel("Background image", { exact: true });
  await field.setInputFiles({ name: "sunset.png", mimeType: "image/png", buffer: png });
  const cover = page.locator('[class*="withImage"]');
  await expect(cover).toHaveCount(1);
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Remove sunset.png" }).click();
  await expect(cover).toHaveCount(0);
  expect(await held(page, 'input[name="background_file"]')).toEqual([]);
  // A file of the wrong kind is refused and leaves the field empty.
  await field.setInputFiles(text("notes.txt"));
  await expect(page.getByText("Choose a JPEG, PNG, or WebP image up to 1.5 MB.")).toBeVisible();
  expect(await held(page, 'input[name="background_file"]')).toEqual([]);

  await field.setInputFiles({ name: "sunset.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Publish appearance" }).click();
  await expect(page.getByText("Appearance published.")).toBeVisible();
  const published = page.locator('[data-published="background"]');
  await expect(published).toContainText("In use now");
  await expect(page.getByRole("list", { name: "Chosen files" })).toHaveCount(0);
  await published.getByRole("button", { name: "Remove" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove background image?" });
  await dialog.getByRole("textbox").fill("DELETE");
  await dialog.getByRole("button", { name: "Remove image" }).click();
  await expect(published).toHaveCount(0);
  await crashes.assertHealthy();
});

test("a lead spreadsheet stays chosen between checking and importing, for several people", async ({ page }) => {
  await admin(page);
  await page.goto("/admin/leads/import");
  await page.locator('input[name="file"]').setInputFiles({ name: "leads.csv", mimeType: "text/csv", buffer: Buffer.from("Name\nE2E Shared Sam\n") });
  const people = page.getByRole("group", { name: "Assign to" });
  await people.getByRole("checkbox").nth(0).check();
  await people.getByRole("checkbox").nth(1).check();
  await expect(people.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByText("1 lead is ready to import.")).toBeVisible();
  await expect(people.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Import leads" }).click();
  await expect(page.getByText("Imported 1 lead.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Chosen files" })).toHaveCount(0);

  // The same lead can be passed on later.
  await page.goto("/admin/leads?q=Shared+Sam");
  await page.getByRole("link", { name: "E2E Shared Sam" }).first().click();
  await expect(page.getByRole("heading", { name: "Assigned", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Change", exact: true }).click();
  const staff = page.getByRole("group", { name: "Assigned staff" });
  await expect(staff.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await staff.getByRole("button", { name: "Clear Assigned staff" }).click();
  await staff.getByRole("checkbox", { name: "Jordan Ellis" }).check();
  await assertNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(staff).toHaveCount(0);
  await expect(page.getByText("Assigned the lead to Jordan Ellis")).toBeVisible();

  // One reminder for each person ticked.
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.locator('input[name="remind_at"]').fill(`${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}T09:00`);
  await page.locator('input[name="note"]').fill("E2E call Sam");
  const remind = page.getByRole("group", { name: "Remind" });
  await expect(remind.getByRole("checkbox", { name: "Me" })).toBeChecked();
  await remind.getByRole("checkbox", { name: "Jordan Ellis" }).check();
  await page.getByRole("button", { name: "Set reminder" }).click();
  await expect(page.locator(".reminder-list li").filter({ hasText: "E2E call Sam" }).first()).toBeVisible();
});

test("a support ticket is shared by several staff, and taken off them again", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await admin(page);
  await page.goto("/admin/support/new?q=customer%40smartchoice.test");
  await page.locator('select[name="contact_id"]').selectOption({ index: 1 });
  const people = page.getByRole("group", { name: "Assigned to" });
  const names = (await people.locator("label").allTextContents()).slice(0, 2).map((name) => name.trim());
  for (const name of names) await people.getByRole("checkbox", { name }).check();
  await page.locator('input[name="subject"]').fill("E2E shared ticket");
  await page.locator('textarea[name="message"]').fill("Two people look after this one.");
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("heading", { name: "E2E shared ticket" })).toBeVisible();
  await expect(page.getByText(/^Assigned to /).first()).toContainText(names[0]);
  await expect(page.getByText(/^Assigned to /).first()).toContainText(names[1]);
  await assertNoHorizontalScroll(page);
  // Changing something else keeps both people; clearing the ticks takes them off.
  await page.locator("#ticket-priority").selectOption("high");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("High priority")).toBeVisible();
  await expect(people.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await people.getByRole("button", { name: "Clear Assigned to" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Unassigned", { exact: true })).toBeVisible();
  await crashes.assertHealthy();
});
