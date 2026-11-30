import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

// 자동 개발용 화면 스크린샷(docs/auto-dev/dev-team.md). 검사가 아니라 사진만 찍으므로 test:e2e와 나눈다.
// `pnpm screenshots`가 데모 데이터로 빌드한 뒤 이 설정으로 돈다. 서버·기기 설정은 e2e 설정을 그대로 쓰고 포트만 바꾼다.
// SHOTS_COMPARE=1(`screenshots:baseline`·`screenshots:compare`)은 기준 사진과 픽셀 비교한다. 명령은 docs/harness/commands.md
const port = 3108;
const baseURL = `http://127.0.0.1:${port}`;
const compare = process.env.SHOTS_COMPARE === "1";

export default defineConfig({
  ...base,
  testDir: "./tests/screenshots",
  // 비교 모드는 바뀐 화면마다 기준·현재·차이(-diff.png) 사진과 changed.txt를 여기 남긴다
  outputDir: compare ? ".auto-dev-tmp/compare" : ".auto-dev-tmp/playwright",
  // 기준 사진은 main에서 찍고 브랜치로 옮겨도 남도록 git이 무시하는 폴더에 둔다
  snapshotPathTemplate: ".auto-dev-tmp/screenshots/baseline/{arg}{ext}",
  expect: {
    // 안티앨리어싱 정도의 색 차이만 넘기고 한 픽셀이라도 다르면 바뀐 화면으로 본다
    toHaveScreenshot: { threshold: 0.1, maxDiffPixels: 0 },
  },
  retries: 0,
  // 시간대를 학원 기준으로 고정해 어느 맥에서 찍어도 날짜·요일이 같다.
  // 줄인 동작(reduce)은 CSS 밖 JS 애니메이션(Recharts 막대·라벨)을 멈춰 사진이 흔들리지 않게 한다
  use: {
    ...base.use,
    baseURL,
    trace: "off",
    timezoneId: "Asia/Seoul",
    contextOptions: { reducedMotion: "reduce" },
  },
  webServer: {
    ...base.webServer,
    command: `pnpm start --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    // 전후 비교 때 이전 빌드를 띄운 서버를 잘못 쓰지 않게 매번 새로 띄운다
    reuseExistingServer: false,
  },
});
