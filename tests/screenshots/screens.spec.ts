import path from "node:path";

import { expect, test } from "@playwright/test";

import { screenshotTargets, screenshotViewports } from "../../src/lib/auto-dev/screenshot-targets";

// 저장 위치: .auto-dev-tmp/screenshots/<SHOTS_LABEL>/<화면>-<폭>.png
// 전후를 비교할 때는 SHOTS_LABEL=before, SHOTS_LABEL=after로 두 번 찍는다.
const outDir = path.join(".auto-dev-tmp", "screenshots", process.env.SHOTS_LABEL || "current");

for (const target of screenshotTargets()) {
  for (const viewport of screenshotViewports) {
    test(`${target.name} · ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(target.path);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main").first()).toBeVisible();

      await page.screenshot({
        path: path.join(outDir, `${target.name}-${viewport.name}.png`),
        fullPage: true,
        animations: "disabled",
        caret: "hide",
      });
    });
  }
}
