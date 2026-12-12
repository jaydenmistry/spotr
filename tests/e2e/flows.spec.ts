import { test, expect } from "./fixtures";

// Functional journeys. Desktop-dark only — behavior doesn't vary by theme.
test.skip(({ theme, isMobile }) => theme !== "dark" || isMobile, "runs once");

test("landing preview: re-scores the sample cars as the buy box changes", async ({ page }) => {
  await page.goto("/");
  const mclaren = page.getByRole("button", { name: /McLaren 720S/ });
  await expect(mclaren).toContainText("INVESTIGATE");
  await page.getByLabel("Target gross").fill("4000");
  await expect(mclaren).toContainText("BUY");
  await page.getByRole("button", { name: /^Ferrari: Opportunistic/ }).click();
  await expect(page.getByRole("button", { name: /2013 Ferrari/ })).toContainText("PASS");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(mclaren).toContainText("INVESTIGATE");
});

test("request access: validates, submits, and lands in the team inbox", async ({ page }) => {
  await page.goto("/request-access");
  await page.getByRole("button", { name: /request access/i }).last().click();
  await expect(page.getByText("Enter your name.")).toBeVisible();

  await page.getByLabel("Full name").fill("Sam Ortiz");
  await page.getByLabel("Work email").fill("sam@ortizmotors.example");
  await page.getByLabel("Dealership or group").fill("Ortiz Motors");
  await page.getByLabel("Your role").selectOption("Buyer / acquisition manager");
  await page.getByRole("button", { name: /request access/i }).last().click();
  await expect(page.getByText("Request received.")).toBeVisible();

  await page.goto("/dashboard/requests");
  await expect(page.getByText("Sam Ortiz")).toBeVisible();
});

test("dossier: opens from the feed, switches tabs, closes with Escape", async ({ page }) => {
  await page.goto("/dashboard/feed");
  await page.getByRole("button", { name: /^open dossier$/i }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("tab", { name: "Practice chat" }).click();
  await expect(dialog.getByText("Simulated", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("command palette: Ctrl+K, filter, Enter navigates", async ({ page }) => {
  await page.goto("/dashboard/feed");
  // The shell (and its key listener) mounts once the session resolves.
  await page.getByRole("button", { name: "Search or jump to…" }).filter({ visible: true }).first().waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: /search commands/i });
  await expect(input).toBeFocused();
  await input.fill("pipe");
  await expect(page.getByRole("option", { name: /Pipeline/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeHidden();
});

test("feed shortcuts: j focuses a card, o opens its dossier", async ({ page }) => {
  await page.goto("/dashboard/feed");
  await page.getByRole("button", { name: /^open dossier$/i }).first().waitFor();
  await page.keyboard.press("j");
  await expect(page.locator("[data-card-focus]").first()).toBeFocused();
  await page.keyboard.press("o");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("theme toggle switches to light and persists", async ({ browser }) => {
  // Own context: the shared fixture re-applies the project theme on every load.
  const context = await browser.newContext({ storageState: "tests/e2e/.auth/admin.json" });
  const page = await context.newPage();
  await page.goto("/dashboard");
  await page.getByRole("switch", { name: "Dark mode" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await context.close();
});

test("signed-out visitors sign in and land where they were headed", async ({ browser }) => {
  const context = await browser.newContext({ storageState: undefined });
  const page = await context.newPage();
  await page.goto("/dashboard/inventory");
  await expect(page).toHaveURL(/\/login/);
  // Signing in returns to the page that was asked for.
  await page.getByLabel("Email").fill("e2e@spotr.test");
  await page.getByLabel("Password").fill("e2e-orchid-lantern-29");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/dashboard\/inventory$/);
  await context.close();
});

test("every dashboard page has its own tab title", async ({ page }) => {
  for (const [path, title] of [["", "Pipeline"], ["/feed", "Opportunity Feed"], ["/inventory", "Inventory"], ["/buybox", "Buy Box"], ["/requests", "Access requests"]]) {
    await page.goto(`/dashboard${path}`);
    await expect(page).toHaveTitle(`${title} | Spotr`);
  }
});

test("cache headers: pages stay fresh, and nothing missing is remembered", async ({ request }) => {
  const cacheControl = async (path: string) => (await request.get(path)).headers()["cache-control"];
  // no-transform keeps Cloudflare from injecting a script the CSP would block.
  for (const path of ["/", "/privacy", "/login"]) expect(await cacheControl(path)).toContain("no-transform");
  for (const path of ["/", "/robots.txt", "/sitemap.xml"]) expect(await cacheControl(path)).not.toMatch(/s-maxage|max-age=[1-9]/);
  for (const path of ["/no-such-page", "/photos/no-such-photo.avif"]) expect(await cacheControl(path)).toContain("no-store");
  expect(await cacheControl("/photos/ferrari-458-960.webp")).toContain("max-age=2592000");
});

test("strict CSP: signed-in pages and login run with no policy violations", async ({ page, browser }) => {
  const violations: string[] = [];
  const watch = (p: typeof page) =>
    p.on("console", (message) => {
      if (/Content Security Policy/i.test(message.text())) violations.push(`${p.url()}: ${message.text()}`);
    });
  watch(page);
  for (const path of ["/dashboard", "/dashboard/feed", "/dashboard/inventory", "/dashboard/buybox", "/dashboard/requests"]) {
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toMatch(/'nonce-[^']+'/);
    await page.waitForLoadState("networkidle");
  }
  // Scripts ran: the palette only opens if the app hydrated under the nonce.
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: /search commands/i })).toBeVisible();

  const context = await browser.newContext();
  const login = await context.newPage();
  watch(login);
  await login.goto("/login");
  await expect(login.getByLabel("Password")).toBeEditable();
  await context.close();
  expect(violations).toEqual([]);
});
