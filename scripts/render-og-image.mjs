// Renders src/app/opengraph-image.jpg (the link-preview card) in SF Pro.
//
// SF Pro can't be shipped with the app, so the card is rasterized locally from
// an installed copy and only the image is committed. Re-run after changing the
// tagline or SITE_DESCRIPTION:  node scripts/render-og-image.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const root = new URL("..", import.meta.url);
const site = readFileSync(new URL("src/lib/site.ts", root), "utf8");
const description = site.match(/SITE_DESCRIPTION =\s*"([^"]+)"/)?.[1];
if (!description) throw new Error("Couldn't read SITE_DESCRIPTION from src/lib/site.ts");

const photo = `data:image/webp;base64,${readFileSync(new URL("public/photos/showroom-1600.webp", root)).toString("base64")}`;

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// The landing hero in one frame: a dark showroom with the matching car lit up.
const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box; }
  body {
    position: relative; width: 1200px; height: 630px; overflow: hidden;
    background: #09090c; color: #f5f5f7;
    font-family: "SF Pro", sans-serif; -webkit-font-smoothing: antialiased;
  }
  .wall { position: absolute; top: 0; right: 0; width: 1683px; height: 630px; background: url(${photo}) 0 0 / 100% 100%; }
  /* Everything but the bay at column 5, row 2 of the photo. */
  .dark { position: absolute; background: rgba(8, 7, 18, 0.6); }
  .bay { position: absolute; left: 1331px; top: 151px; width: 352px; height: 159px; }
  .bay i { position: absolute; width: 24px; height: 24px; border: 0 solid #a89dff; }
  .match {
    position: absolute; left: 22px; top: 26px; padding: 7px 15px; border-radius: 99px;
    font-size: 18px; font-weight: 650; color: #06210d; background: #45e060;
  }
  .scrim {
    position: absolute; inset: 0;
    background: linear-gradient(to top, rgba(9, 9, 12, 0.85), transparent 40%),
      linear-gradient(to right, rgba(9, 9, 12, 0.97) 12%, rgba(9, 9, 12, 0.86) 42%, transparent 78%);
  }
  .copy { position: absolute; inset: 0; padding: 0 72px; display: flex; flex-direction: column; justify-content: center; }
  .brand { display: flex; align-items: center; gap: 16px; font-size: 40px; font-weight: 700; letter-spacing: -1.4px; }
  .tagline { margin-top: 40px; font-size: 96px; font-weight: 700; letter-spacing: -4px; line-height: 1.02; }
  .tagline span { display: block; width: fit-content; padding: 0 6px 12px 0; margin-bottom: -12px; }
  .gradient { background: linear-gradient(135deg, #8a6bff, #5b7bff 50%, #3ea6ff); -webkit-background-clip: text; color: transparent; }
  .description { margin-top: 34px; font-size: 25px; line-height: 1.4; color: #c9c9d2; max-width: 620px; }
</style></head><body>
  <div class="wall">
    <div class="dark" style="inset: 0 0 auto; height: 151px"></div>
    <div class="dark" style="top: 151px; left: 0; width: 1331px; height: 159px"></div>
    <div class="dark" style="top: 310px; inset-inline: 0; bottom: 0"></div>
  </div>
  <div class="scrim"></div>
  <div class="wall" style="background: none">
    <div class="bay">
      <i style="left: 22px; top: 14px; border-width: 3px 0 0 3px"></i><i style="right: 22px; top: 14px; border-width: 3px 3px 0 0"></i>
      <i style="left: 22px; bottom: 8px; border-width: 0 0 3px 3px"></i><i style="right: 22px; bottom: 8px; border-width: 0 3px 3px 0"></i>
      <span class="match" style="left: 34px">Fits your buy box</span>
    </div>
  </div>
  <div class="copy">
    <div class="brand">
      <svg width="54" height="54" viewBox="0 0 32 32">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#8a6bff" />
            <stop offset="0.55" stop-color="#5b7bff" />
            <stop offset="1" stop-color="#3ea6ff" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill="url(#g)" />
        <path d="M22.6 11.2A8 8 0 1 0 24 16" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" />
        <circle cx="16" cy="16" r="3.1" fill="#fff" />
      </svg>
      spotr
    </div>
    <div class="tagline"><span>Spot it first.</span><span class="gradient">Buy it right.</span></div>
    <div class="description">${escape(description)}</div>
  </div>
</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html);

  // A missing font falls back silently, so compare against the fallback's width.
  const installed = await page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    const width = (font) => ((ctx.font = font), ctx.measureText("Spot it first. Buy it right.").width);
    return width('64px "SF Pro", monospace') !== width("64px monospace");
  });
  if (!installed) throw new Error("SF Pro isn't installed on this machine, so the card would render in a fallback font.");

  writeFileSync(new URL("src/app/opengraph-image.jpg", root), await page.screenshot({ type: "jpeg", quality: 88 }));
  console.log("Wrote src/app/opengraph-image.jpg");
} finally {
  await browser.close();
}
