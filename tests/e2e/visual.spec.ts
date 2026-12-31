import { test, expect, pinTimestamps, settle, timeSensitive } from "./fixtures";

// Visual regression across themes and viewports (see playwright.config.ts).
// Update baselines with: npm run test:e2e:docker -- --update-snapshots

const PUBLIC_PAGES = [
  { name: "landing", path: "/" },
  { name: "request-access", path: "/request-access" },
  { name: "privacy", path: "/privacy" },
  { name: "not-found", path: "/this-page-does-not-exist" },
];

const APP_PAGES = [
  { name: "feed", path: "/dashboard/feed" },
  { name: "pipeline", path: "/dashboard" },
  { name: "inventory", path: "/dashboard/inventory" },
  { name: "buybox", path: "/dashboard/buybox" },
  { name: "team", path: "/dashboard/team" },
  { name: "requests", path: "/dashboard/requests" },
];

for (const { name, path } of PUBLIC_PAGES) {
  test(`public: ${name}`, async ({ page }) => {
    await page.goto(path);
    await settle(page);
    await expect(page).toHaveScreenshot(`${name}.png`, { mask: timeSensitive(page) });
  });
}

// Signed out: the shared storage state would redirect away from login, and
// change what an invite says.
for (const { name, path } of [{ name: "login", path: "/login" }, { name: "invite", path: "/invite#e2e-invite" }, { name: "reset", path: "/reset#e2e-reset" }]) {
  test(`public: ${name}`, async ({ browser, theme }) => {
    const context = await browser.newContext({ storageState: undefined, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.addInitScript((value) => localStorage.setItem("spotr-theme", value), theme);
    await page.goto(path);
    await settle(page);
    await expect(page).toHaveScreenshot(`${name}.png`);
    await context.close();
  });
}

test("public: demo", async ({ browser, theme, viewport, isMobile, deviceScaleFactor, userAgent }) => {
  const context = await browser.newContext({
    storageState: undefined, reducedMotion: "reduce", viewport, isMobile, deviceScaleFactor, userAgent,
    // A network of its own, so the demo limit doesn't add up across tests.
    extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${theme === "light" ? 1 : isMobile ? 2 : 3}` },
  });
  const page = await context.newPage();
  await page.addInitScript((value) => localStorage.setItem("spotr-theme", value), theme);
  await page.goto("/demo");
  await expect(page).toHaveURL(/\/dashboard\/feed$/);
  await settle(page);
  await expect(page).toHaveScreenshot("demo.png", { mask: timeSensitive(page) });
  await page.getByRole("button", { name: /^open dossier$/i }).first().click();
  await page.getByRole("heading", { name: "Similar cars" }).evaluate((heading) => heading.scrollIntoView({ block: "start" }));
  await settle(page);
  await expect(page).toHaveScreenshot("similar-cars.png", { mask: timeSensitive(page) });
  await context.close();
});

// The journeys in flows.spec.ts add to the team's history, so the picture has its own.
const TEAM_HISTORY = [
  { id: "2", type: "password_reset", actor: "casey@spotr.test", person: "morgan@spotr.test", role: "member", at: "2026-01-02T14:00:00Z" },
  { id: "1", type: "joined", actor: "e2e@spotr.test", person: "casey@spotr.test", role: "admin", at: "2026-01-01T14:00:00Z" },
];

for (const { name, path } of APP_PAGES) {
  test(`app: ${name}`, async ({ page }) => {
    await page.route("**/api/team", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), history: { entries: TEAM_HISTORY, more: false } } });
    });
    await page.goto(path);
    await settle(page);
    await pinTimestamps(page);
    await expect(page).toHaveScreenshot(`${name}.png`, { mask: timeSensitive(page) });
  });
}

test("app: dossier", async ({ page }) => {
  await page.goto("/dashboard/feed");
  await settle(page);
  await page.getByRole("button", { name: /^open dossier$/i }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("dossier.png", { mask: timeSensitive(page) });
});

test("app: assign menu", async ({ page }) => {
  await page.goto("/dashboard/feed");
  await settle(page);
  await page.getByRole("button", { name: "Assign to someone else" }).first().click();
  await expect(page.getByRole("dialog", { name: "Assign to" }).getByRole("button").first()).toBeFocused();
  await settle(page);
  await expect(page).toHaveScreenshot("assign-menu.png", { mask: timeSensitive(page) });
});

test("app: command palette", async ({ page }) => {
  await page.goto("/dashboard/feed");
  await settle(page);
  await page.getByRole("button", { name: "Search or jump to…" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("combobox", { name: /search commands/i })).toBeFocused();
  await settle(page);
  await expect(page).toHaveScreenshot("command-palette.png", { mask: timeSensitive(page) });
});

test("app: keyboard shortcuts", async ({ page }) => {
  await page.goto("/dashboard/feed");
  await settle(page);
  await page.keyboard.press("Shift+?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("keyboard-shortcuts.png", { mask: timeSensitive(page) });
});
