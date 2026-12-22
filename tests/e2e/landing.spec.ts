import { test, expect } from "./fixtures";

// The page most people see first, so it runs in Chrome, Safari and Firefox
// engines (see playwright.config.ts).
test.skip(({ theme, isMobile }) => theme !== "dark" || isMobile, "runs once per browser");

test("landing preview: re-scores the sample cars as the buy box changes", async ({ page }) => {
  await page.goto("/");
  const mclaren = page.getByRole("button", { name: /McLaren 720S/ });
  await expect(mclaren).toContainText("INVESTIGATE");
  await page.getByLabel("Target gross").fill("2000");
  await expect(mclaren).toContainText("BUY");
  await page.getByRole("button", { name: /^Ferrari: Opportunistic/ }).click();
  await expect(page.getByRole("button", { name: /2013 Ferrari/ })).toContainText("PASS");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(mclaren).toContainText("INVESTIGATE");
});

test("landing sections: links and shared URLs land where they point", async ({ page }) => {
  // With normal scrolling, on a phone-sized page: sections rendered late must
  // not push the target away after the jump.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  const offset = async (id: string) => {
    // Wait for the scroll to come to rest; software rendering can take a while.
    for (let last = NaN, still = 0; ; ) {
      const y = Math.round((await page.locator(`#${id}`).boundingBox())!.y);
      still = y === last ? still + 1 : 0;
      if (still === 5) return Math.abs(y);
      last = y;
      await page.waitForTimeout(150);
    }
  };

  for (const id of ["how-it-works", "product", "faq"]) {
    await page.goto("about:blank");
    await page.goto(`/#${id}`);
    expect(await offset(id), `opening /#${id}`).toBeLessThan(5);
  }

  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "FAQ" }).click();
  expect(await offset("faq"), "footer link to the FAQ").toBeLessThan(5);
});

test("landing page: loads without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
});
