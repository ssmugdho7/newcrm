import { expect, test } from "@playwright/test";
import { accounts, signIn, watchForCrashes } from "./helpers";

/** What the pages send with every question to the API, so that the session in the cookie counts. */
const asPage = { headers: { "X-CRM-Browser": "session" } };

test("an administrator asks how to upload a logo and follows the link there", async ({ page }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Ask for help" }).click();
  const chat = page.getByRole("dialog", { name: "Help chat" });
  await expect(chat.getByLabel("Your question")).toBeFocused();
  await chat.getByLabel("Your question").fill("Where do I upload the company logo?");
  await page.keyboard.press("Enter");
  await expect(chat.getByRole("log")).toContainText("Publish appearance");

  // The chat stays open beside the page it leads to, and survives a refresh.
  await chat.getByRole("link", { name: "Open this page" }).click();
  await expect(page).toHaveURL(/\/admin\/appearance$/);
  await expect(chat).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Ask for help" }).click();
  await expect(chat.getByRole("log")).toContainText("Where do I upload the company logo?");
  await chat.getByRole("button", { name: "Start a new chat" }).click();
  await expect(chat.getByRole("log")).not.toContainText("Where do I upload");
  await page.keyboard.press("Escape");
  await expect(chat).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ask for help" })).toBeFocused();
  await crashes.assertHealthy();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 740 } });

  test("staff pick a suggested question, and hear who can help with one their account can't do", async ({ page }) => {
    const crashes = watchForCrashes(page);
    await signIn(page, "staff", accounts.staff);
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/leads");
    await page.getByRole("button", { name: "Ask for help" }).click();
    const chat = page.getByRole("dialog", { name: "Help chat" });
    await chat.getByRole("button", { name: "Add a lead" }).click();
    await expect(chat.getByRole("log")).toContainText("press New lead");
    await chat.getByLabel("Your question").fill("how do I change the tax rate");
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByRole("log")).toContainText("Only an administrator can do this");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // The chat fills the phone's screen, so a link closes it.
    await chat.getByRole("link", { name: "Open this page" }).first().click();
    await expect(page).toHaveURL(/\/admin\/leads\/new$/);
    await expect(chat).toHaveCount(0);
    await crashes.assertHealthy();
  });
});

test("customers have no help chat", async ({ page }) => {
  await signIn(page, "customer", accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole("button", { name: "Ask for help" })).toHaveCount(0);
  expect((await page.request.get("/api/v1/help", asPage)).status()).toBe(403);
});

test("the help chat and the voice disappear when they are locked, and come back with the code", async ({ page, browser }) => {
  const crashes = watchForCrashes(page);
  await signIn(page, "staff", accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/addons");
  const chat = page.getByRole("button", { name: "Ask for help" });
  const voice = page.getByRole("button", { name: "Speak a command" });
  try {
    await page.getByRole("button", { name: "Lock Help chat" }).click();
    await expect(chat).toHaveCount(0);
    await page.getByRole("button", { name: "Lock Voice commands" }).click();
    await expect(voice).toHaveCount(0);

    // Hidden for the rest of the staff too, and the server refuses it.
    const other = await browser.newPage();
    await signIn(other, "staff", accounts.staff);
    await expect(other).toHaveURL(/\/admin$/);
    await expect(other.getByRole("button", { name: "Ask for help" })).toHaveCount(0);
    await expect(other.getByRole("button", { name: "Speak a command" })).toHaveCount(0);
    expect((await other.request.get("/api/v1/help", asPage)).status()).toBe(423);
    expect((await other.request.get("/api/v1/voice", asPage)).status()).toBe(423);
    await other.close();

    const card = page.getByRole("region", { name: "Voice commands" });
    await card.getByLabel("Code").fill("wrong");
    await card.getByRole("button", { name: "Unlock Voice commands" }).click();
    await expect(card.getByRole("alert")).toHaveText("That code is not right.");
  } finally {
    for (const [name, button] of [["Help chat", chat], ["Voice commands", voice]] as const) {
      const unlock = page.getByRole("button", { name: `Unlock ${name}` });
      if (await unlock.count()) {
        await page.getByRole("region", { name }).getByLabel("Code").fill("Demo code");
        await unlock.click();
      }
      await expect(button).toBeVisible();
    }
  }
  await crashes.assertHealthy();
});
