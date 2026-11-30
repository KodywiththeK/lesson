import { appendFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { screenshotTargets, screenshotViewports } from "../../src/lib/auto-dev/screenshot-targets";

// 명령과 저장 위치는 docs/harness/commands.md의 `pnpm screenshots*`. SHOTS_COMPARE=1이면 찍는 대신 기준과 비교한다
const compare = process.env.SHOTS_COMPARE === "1";
const outDir = path.join(".auto-dev-tmp", "screenshots", process.env.SHOTS_LABEL || "current");

// 데모 데이터가 몰려 있는 평일 낮(e2e와 같은 시각). '오늘'·달력이 찍는 날마다 바뀌지 않게 고정한다
const fixedNow = new Date("2026-08-21T12:00:00+09:00");

const shotOptions = { fullPage: true, animations: "disabled", caret: "hide" } as const;

if (compare) {
  test.afterEach(async ({}, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus) return;
    appendFileSync(
      path.join(testInfo.project.outputDir, "changed.txt"),
      `${testInfo.title}\t${path.relative(process.cwd(), testInfo.outputDir)}\n`,
    );
  });
}

for (const target of screenshotTargets()) {
  for (const viewport of screenshotViewports) {
    const name = `${target.name}-${viewport.name}.png`;

    test(`${target.name} · ${viewport.name}`, async ({ page }) => {
      await page.clock.setFixedTime(fixedNow);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(target.path);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main").first()).toBeVisible();

      if (compare) {
        await expect(page).toHaveScreenshot(name, shotOptions);
      } else {
        await page.screenshot({ ...shotOptions, path: path.join(outDir, name) });
      }
    });
  }
}
