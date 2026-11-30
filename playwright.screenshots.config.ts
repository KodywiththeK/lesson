import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

// 자동 개발용 화면 스크린샷(docs/auto-dev/dev-team.md). 검사가 아니라 사진만 찍으므로 test:e2e와 나눈다.
// `pnpm screenshots`가 데모 데이터로 빌드한 뒤 이 설정으로 돈다. 서버·기기 설정은 e2e 설정을 그대로 쓰고 포트만 바꾼다.
const port = 3108;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  ...base,
  testDir: "./tests/screenshots",
  outputDir: ".auto-dev-tmp/playwright",
  retries: 0,
  use: { ...base.use, baseURL, trace: "off" },
  webServer: {
    ...base.webServer,
    command: `pnpm start --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    // 전후 비교 때 이전 빌드를 띄운 서버를 잘못 쓰지 않게 매번 새로 띄운다
    reuseExistingServer: false,
  },
});
