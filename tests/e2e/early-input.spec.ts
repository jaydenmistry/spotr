import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

// What someone fills in while the scripts are still loading has to count. Each
// browser keeps early input its own way, so this runs in all three engines.
test.skip(({ theme, isMobile }) => theme !== "dark" || isMobile, "runs once per browser");
test.use({ storageState: { cookies: [], origins: [] } });

/** Opens a page and fills it in before any of its scripts arrive. */
async function fillInEarly(page: Page, path: string, fillIn: () => Promise<unknown>) {
  let deliver = () => {};
  const filledIn = new Promise<void>((resolve) => (deliver = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await filledIn;
    await route.continue();
  });
  await page.goto(path, { waitUntil: "commit" });
  await fillIn();
  deliver();
  await page.waitForLoadState("networkidle");
}

const mclaren = (page: Page) => page.getByRole("button", { name: /McLaren 720S/ });

test("main page: the scores follow a slider moved before the page was ready", async ({ page }) => {
  const slider = page.getByLabel("Target gross");
  await fillInEarly(page, "/", () => slider.fill("2000"));
  await expect(slider).toHaveValue("2000");
  await expect(slider).toHaveAttribute("aria-valuetext", "$2,000");
  await expect(mclaren(page)).toContainText("BUY");
});

test("main page: the sliders and scores still agree after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Target gross").fill("2000");
  await expect(mclaren(page)).toContainText("BUY");
  await page.reload();
  await page.waitForLoadState("networkidle");
  // Firefox puts the slider back where it was. The others start over.
  const moved = (await page.getByLabel("Target gross").inputValue()) === "2000";
  await expect(page.getByLabel("Target gross")).toHaveAttribute("aria-valuetext", moved ? "$2,000" : "$4,000");
  await expect(mclaren(page)).toContainText(moved ? "BUY" : "INVESTIGATE");
});

test("login: sends what was filled in before the page was ready", async ({ page }) => {
  const sent = page.waitForRequest("**/api/auth/callback/credentials*");
  await page.route("**/api/auth/callback/credentials*", (route) => route.abort());
  await fillInEarly(page, "/login", async () => {
    await page.getByLabel("Email").fill("early@spotr.test");
    await page.getByLabel("Password").fill("typed-too-soon");
    // Too soon to sign in, but it mustn't reload the page and lose it all.
    await page.keyboard.press("Enter");
  });
  await page.getByRole("button", { name: "Sign in" }).click();
  const body = new URLSearchParams((await sent).postData() ?? "");
  expect([body.get("email"), body.get("password")]).toEqual(["early@spotr.test", "typed-too-soon"]);
});

test("request access: sends what was filled in before the page was ready", async ({ page, browserName }) => {
  let sent: unknown;
  await page.route("**/api/access-requests", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { ok: true } });
  });
  await fillInEarly(page, "/request-access", async () => {
    await page.getByLabel("Full name").fill("Sam Ortiz");
    await page.getByLabel("Work email").fill("sam@ortizmotors.example");
    await page.getByLabel("Dealership or group").fill("Ortiz Motors");
    await page.getByLabel("Your role").selectOption("Buyer / acquisition manager");
    await page.getByLabel("Anything we should know?").fill("Trucks, mostly.");
    await page.getByLabel("Dealership or group").press("Enter");
  });
  // Firefox puts it all back after a reload, which has to count too.
  if (browserName === "firefox") await page.reload();
  await page.getByRole("main").getByRole("button", { name: "Request access" }).click();
  await expect(page.getByText("Request received.")).toBeVisible();
  expect(sent).toMatchObject({ name: "Sam Ortiz", email: "sam@ortizmotors.example", dealership: "Ortiz Motors", role: "Buyer / acquisition manager", message: "Trucks, mostly." });
});
