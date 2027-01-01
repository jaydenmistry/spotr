import { test, expect } from "./fixtures";

// Functional journeys. Desktop-dark only — behavior doesn't vary by theme.
test.skip(({ theme, isMobile }) => theme !== "dark" || isMobile, "runs once");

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
  // The page itself, since a session it didn't notice would send them right back.
  await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await context.close();
});

test("a session check that fails leaves people where they are, until one says they're signed out", async ({ browser }) => {
  const context = await browser.newContext({ storageState: "tests/e2e/.auth/admin.json" });
  const page = await context.newPage();
  await page.goto("/dashboard/feed");
  const openDossier = page.getByRole("button", { name: /^open dossier$/i }).first();
  await openDossier.waitFor();
  // What the page hears when someone comes back to its tab.
  const comeBack = () => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

  await page.route("**/api/auth/session", (route) => route.abort());
  const failed = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/auth/session"));
  await comeBack();
  await failed;
  await openDossier.click();
  await expect(page.getByRole("dialog", { name: /dossier$/ })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/feed$/);

  await page.unroute("**/api/auth/session");
  await context.clearCookies();
  await comeBack();
  await expect(page).toHaveURL(/\/login$/);
  await context.close();
});

test("team: an admin invites someone, they join and work, and removing them signs them out", async ({ page, browser }) => {
  await page.goto("/dashboard/team");
  await page.getByLabel("Work email").fill("sam@ortizmotors.example");
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();
  expect(link).toMatch(/\/invite#[\w-]{43}$/);

  // Someone else's browser, and what it sends: the secret must never be in a URL.
  const context = await browser.newContext({ storageState: undefined });
  const urls: string[] = [];
  context.on("request", (request) => urls.push(request.url()));
  const sam = await context.newPage();
  await sam.goto(link);
  await expect(sam.getByText("e2e@spotr.test")).toBeVisible();
  await sam.getByLabel("New password").fill("copper-meadow-lantern-7");
  await sam.getByRole("button", { name: "Join" }).click();
  await expect(sam).toHaveURL(/\/dashboard\/feed$/);
  const secret = link.split("#")[1];
  expect(urls.filter((url) => url.split("#")[0].includes(secret))).toEqual([]);

  // A member sees the team, but not the controls or Spotr's own inbox.
  await sam.goto("/dashboard/team");
  await expect(sam.getByText("morgan@spotr.test")).toBeVisible();
  await expect(sam.getByLabel("Work email")).toHaveCount(0);
  await expect(sam.getByRole("link", { name: "Access requests" })).toHaveCount(0);
  expect((await context.request.get("/api/access-requests")).status()).toBe(403);

  // The link is used up.
  const late = await browser.newContext({ storageState: undefined });
  const latecomer = await late.newPage();
  await latecomer.goto(link);
  await expect(latecomer.getByText("This invite doesn't work anymore.")).toBeVisible();
  await late.close();

  await page.reload();
  const row = page.getByRole("region", { name: /people$/ }).getByRole("listitem").filter({ hasText: "sam@ortizmotors.example" });
  await row.getByRole("button", { name: /^Remove/ }).click();
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row).toHaveCount(0);
  await sam.goto("/dashboard/team");
  await expect(sam).toHaveURL(/\/login/);
  await context.close();
});

test("password reset: an admin makes a link, and using it swaps the password and ends old sessions", async ({ page, browser }) => {
  const [email, oldPassword, newPassword] = ["kit@ortizmotors.example", "copper-meadow-lantern-7", "velvet-orbit-canyon-3"];
  const signIn = async (visitor: typeof page, password: string) => {
    await visitor.goto("/login");
    await visitor.getByLabel("Email").fill(email);
    await visitor.getByLabel("Password").fill(password);
    await visitor.getByRole("button", { name: /sign in/i }).click();
  };
  const { token } = await (await page.request.post("/api/team/invites", { data: { email, role: "member" } })).json();
  const old = await browser.newContext({ storageState: undefined });
  expect((await old.request.post("/api/invites/accept", { data: { token, password: oldPassword } })).status()).toBe(201);
  const oldPage = await old.newPage();
  await signIn(oldPage, oldPassword);
  await expect(oldPage).toHaveURL(/\/dashboard/);

  await page.goto("/dashboard/team");
  const row = page.getByRole("region", { name: /people$/ }).getByRole("listitem").filter({ hasText: email });
  await row.getByRole("button", { name: /^Reset password/ }).click();
  const link = await page.getByRole("textbox", { name: "Password reset link" }).inputValue();
  expect(link).toMatch(/\/reset#[\w-]{43}$/);
  await expect(row.getByText("Reset link from you")).toBeVisible();

  const fresh = await browser.newContext({ storageState: undefined });
  const urls: string[] = [];
  fresh.on("request", (request) => urls.push(request.url()));
  const kit = await fresh.newPage();
  await kit.goto(link);
  await kit.getByLabel("New password").fill(newPassword);
  await kit.getByRole("button", { name: "Save and sign in" }).click();
  await expect(kit).toHaveURL(/\/dashboard\/feed$/);
  expect(urls.filter((url) => url.split("#")[0].includes(link.split("#")[1]))).toEqual([]);
  // They can see who did it.
  await kit.goto("/dashboard/team");
  await expect(kit.getByRole("region", { name: "Changes to your account" }).getByText("Your password was reset with a link from e2e@spotr.test")).toBeVisible();

  // Where they were signed in with the old one, they aren't anymore, and it won't get them back in.
  await oldPage.goto("/dashboard/team");
  await expect(oldPage).toHaveURL(/\/login/);
  await signIn(oldPage, oldPassword);
  await expect(oldPage.getByText("That email and password don't match.")).toBeVisible();

  const { people } = await (await page.request.get("/api/team")).json();
  const { id } = people.find((person: { email: string }) => person.email === email);
  expect((await page.request.delete(`/api/team?id=${id}`)).ok()).toBe(true);
  // Even once they're gone.
  await page.reload();
  const history = page.getByRole("region", { name: "Recent changes" });
  await expect(history.getByText(`${email}'s password was reset with a link from you`)).toBeVisible();
  await expect(history.getByText(`You removed ${email}`)).toBeVisible();
  await old.close();
  await fresh.close();
});

test("assigning: an admin gives someone a car, who finds it, hands it on, and can't take it back", async ({ page, browser }) => {
  const [email, password] = ["lee@ortizmotors.example", "copper-meadow-lantern-7"];
  const { token } = await (await page.request.post("/api/team/invites", { data: { email, role: "member" } })).json();
  // A network of its own, so signing in doesn't use up the limit the other tests share.
  const context = await browser.newContext({ storageState: undefined, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.4" } });
  expect((await context.request.post("/api/invites/accept", { data: { token, password } })).status()).toBe(201);

  const card = page.getByRole("article").filter({ hasText: "2018 McLaren 720S" });
  await page.goto("/dashboard/feed");
  await card.getByRole("button", { name: "Assign to someone else" }).click();
  await page.getByRole("dialog", { name: "Assign to" }).getByRole("button", { name: email }).click();
  await expect(card.getByText(email, { exact: true })).toBeVisible();

  const lee = await context.newPage();
  await lee.goto("/login");
  await lee.getByLabel("Email").fill(email);
  await lee.getByLabel("Password").fill(password);
  await lee.getByRole("button", { name: /sign in/i }).click();
  await expect(lee).toHaveURL(/\/dashboard/);
  await lee.goto("/dashboard");
  const row = lee.locator(".attention-row").filter({ hasText: "2018 McLaren 720S" });
  await expect(row.getByText("Assigned to You")).toBeVisible();
  await row.getByRole("button", { name: "Open dossier" }).click();

  // From the keyboard. Tab goes around the names, and Escape leaves the dossier open.
  const dossier = lee.getByRole("dialog", { name: /dossier$/ });
  const arrow = dossier.getByRole("button", { name: "Assign to someone else" });
  const names = lee.getByRole("dialog", { name: "Assign to" }).getByRole("listitem").getByRole("button");
  await arrow.press("Enter");
  await expect(names).toHaveText([/casey@spotr\.test/, /e2e@spotr\.test/, /morgan@spotr\.test/]);
  for (const index of [0, 1, 2, 0]) {
    await expect(names.nth(index)).toBeFocused();
    await lee.keyboard.press("Tab");
  }
  await lee.keyboard.press("Escape");
  await expect(names).toHaveCount(0);
  await expect(arrow).toBeFocused();
  await lee.keyboard.press("Enter");
  await expect(names.first()).toBeFocused();
  await lee.keyboard.press("Enter");
  await expect(dossier.getByRole("status").filter({ hasText: "Assigned to casey@spotr.test" })).toHaveCount(1);
  await expect(dossier.getByRole("button", { name: /assign/i })).toHaveCount(0);
  await expect(dossier.getByRole("button", { name: "Watch" })).toBeFocused();
  await dossier.getByRole("tab", { name: "Activity" }).click();
  await expect(dossier.getByText("Reassigned from you to casey@spotr.test")).toBeVisible();
  await expect(dossier.getByText("Assigned to you", { exact: true })).toBeVisible();

  // Put everything back for the screenshots.
  await page.reload();
  await expect(card.getByText("casey@spotr.test", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Take over" }).click();
  await card.getByRole("button", { name: "Unassign" }).click();
  await expect(card.getByRole("button", { name: "Assign to me" })).toBeVisible();
  const { people } = await (await page.request.get("/api/team")).json();
  const { id } = people.find((person: { email: string }) => person.email === email);
  expect((await page.request.delete(`/api/team?id=${id}`)).ok()).toBe(true);
  await context.close();
});

test("every dashboard page has its own tab title", async ({ page }) => {
  for (const [path, title] of [["", "Pipeline"], ["/feed", "Opportunity Feed"], ["/inventory", "Inventory"], ["/buybox", "Buy Box"], ["/team", "Team"], ["/requests", "Access requests"]]) {
    await page.goto(`/dashboard${path}`);
    await expect(page).toHaveTitle(`${title} | Spotr`);
  }
});

test("cache headers: pages stay fresh, and nothing missing is remembered", async ({ request }) => {
  const cacheControl = async (path: string) => (await request.get(path)).headers()["cache-control"];
  // No-Transform keeps Cloudflare from injecting a script the CSP would block,
  // but written in lowercase it would also turn off our own compression.
  for (const path of ["/", "/privacy", "/login", "/invite", "/reset"]) {
    expect(await cacheControl(path)).toMatch(/no-transform/i);
    expect((await request.get(path)).headers()["content-encoding"]).toBe("gzip");
  }
  for (const path of ["/", "/robots.txt", "/sitemap.xml"]) expect(await cacheControl(path)).not.toMatch(/s-maxage|max-age=[1-9]/);
  for (const path of ["/no-such-page", "/photos/no-such-photo.avif"]) expect(await cacheControl(path)).toContain("no-store");
  expect(await cacheControl("/photos/ferrari-458-960.webp")).toContain("max-age=2592000");
});

test("strict CSP: signed-in pages, login and one-time links run with no policy violations", async ({ page, browser }) => {
  const violations: string[] = [];
  const watch = (p: typeof page) =>
    p.on("console", (message) => {
      if (/Content Security Policy/i.test(message.text())) violations.push(`${p.url()}: ${message.text()}`);
    });
  watch(page);
  for (const path of ["/dashboard", "/dashboard/feed", "/dashboard/inventory", "/dashboard/buybox", "/dashboard/team", "/dashboard/requests"]) {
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
  for (const link of ["/invite#e2e-invite", "/reset#e2e-reset"]) {
    expect((await login.goto(link))?.headers()["content-security-policy"]).toMatch(/'nonce-[^']+'/);
    await expect(login.getByLabel("New password")).toBeEditable();
  }
  await context.close();
  expect(violations).toEqual([]);
});
