import type { Browser } from "@playwright/test";
import { test, expect } from "./fixtures";

test.skip(({ theme, isMobile }) => theme !== "dark" || isMobile, "runs once");

/** Random, so the demo limit doesn't add up across tests or their retries. */
const newNetwork = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join(".")}`;

/** A stranger with no session. */
async function newVisitor(browser: Browser, network = newNetwork()) {
  const context = await browser.newContext({ storageState: undefined, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": network } });
  return context.newPage();
}

test("demo: opens from the main page, takes changes, and is private to each visitor", async ({ browser }) => {
  const first = await newVisitor(browser);
  await first.goto("/");
  await first.getByRole("main").getByRole("link", { name: "Try the demo" }).first().click();
  await expect(first).toHaveURL(/\/dashboard\/feed$/);
  await expect(first.getByText("Private demo.")).toBeVisible();
  const truck = first.getByRole("article").filter({ hasText: "2022 Ford F-150 XLT" });
  await expect(truck).toContainText("BUY");

  await truck.getByRole("button", { name: "Pass" }).click();
  await first.getByRole("dialog").getByLabel("Reason").selectOption("price_too_high");
  await first.getByRole("dialog").getByRole("button", { name: "Pass", exact: true }).click();
  await expect(truck).toHaveCount(0);

  const second = await newVisitor(browser);
  await second.goto("/demo");
  await expect(second.getByRole("article").filter({ hasText: "2022 Ford F-150 XLT" })).toBeVisible();
  await first.context().close();
  await second.context().close();
});

test("demo: explains a price with similar cars, and pulls more listings", async ({ browser }) => {
  const page = await newVisitor(browser);
  await page.goto("/demo");
  await page.getByRole("button", { name: /^open dossier$/i }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("img", { name: /^This car asks \$121,900 .* Similar cars suggest/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Show as table" }).click();
  expect(await dialog.getByRole("row").count()).toBeGreaterThan(20);
  await expect(dialog.getByRole("row", { name: /\(this car\)/ })).toContainText("$121,900");
  await page.keyboard.press("Escape");

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Pull sample listings" }).click();
  await expect(page.getByText("Pulled 3 new sample listings.")).toBeVisible();
  await page.context().close();
});

test("demo: comes with a team, so a car can be claimed, found again and handed over", async ({ browser }) => {
  const page = await newVisitor(browser);
  await page.goto("/demo");
  const truck = page.getByRole("article").filter({ hasText: "2022 Ford F-150 XLT" });
  await truck.getByRole("button", { name: "Assign to me" }).click();
  await expect(truck.getByText("You", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "My cars" }).click();
  await expect(page.getByText(/^Showing 1–3 of 3 open cars assigned to you$/)).toBeVisible();

  // From the keyboard, which stays where it is on a button that changes, and
  // moves on to the next car when this one leaves the tab.
  await truck.getByRole("button", { name: "Watch" }).press("Enter");
  await expect(truck.getByRole("button", { name: "Watching" })).toBeFocused();
  await truck.getByRole("button", { name: "Assign to someone else" }).press("Enter");
  await page.getByRole("dialog", { name: "Assign to" }).getByRole("button", { name: /^Jordan/ }).press("Enter");
  await expect(truck).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Open dossier for 2020 Jeep Wrangler Rubicon/ })).toBeFocused();
  await expect(page.getByText("Jordan has the 2022 Ford F-150 XLT now.")).toBeVisible();

  // It's Jordan's now, so only an admin could take it back.
  await page.getByRole("tab", { name: "Opportunities" }).click();
  await expect(truck.getByText("Jordan", { exact: true })).toBeVisible();
  await expect(truck.getByRole("button", { name: /assign/i })).toHaveCount(0);
  await truck.getByRole("button", { name: /^open dossier$/i }).click();
  await page.getByRole("dialog").getByRole("tab", { name: "Activity" }).click();
  await expect(page.getByRole("dialog").getByText("Reassigned from you to Jordan")).toBeVisible();

  await page.goto("/dashboard/team");
  await expect(page.getByRole("listitem").filter({ hasText: "Jordan" })).toContainText(/Made up.*Member · 3 open cars/);
  await page.goto("/dashboard");
  await expect(page.locator(".attention-row").filter({ hasText: "2018 Toyota Tacoma" }).getByText("Assigned to Jordan")).toBeVisible();
  await page.getByRole("button", { name: "My cars" }).click();
  await expect(page.locator(".attention-row")).toHaveCount(2);
  await expect(page.locator("body")).not.toContainText("demo.invalid");
  await page.context().close();
});

test("demo: starting too many explains itself", async ({ browser }) => {
  const network = newNetwork();
  for (let count = 0; count < 5; count++) {
    const page = await newVisitor(browser, network);
    await page.goto("/demo");
    await expect(page).toHaveURL(/\/dashboard\/feed$/);
    await page.context().close();
  }
  const page = await newVisitor(browser, network);
  await page.goto("/demo");
  await expect(page.getByRole("alert").filter({ hasText: "Too many demos" })).toBeVisible();
  await page.context().close();
});
